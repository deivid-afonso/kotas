import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CircleDollarSign,
  ExternalLink,
  Plus,
  QrCode,
  Search,
  Trash2,
  WalletCards,
} from "lucide-react";
import {
  deleteCharge,
  generateAnnualCharges,
  getReceiptSignedUrl,
  listAllCharges,
  updateChargeStatus,
} from "../api/charges";
import { getAppSettings } from "../api/settings";
import { ApiError } from "../api/client";
import type { AnnualCharge, AppSettings, ChargeStatus } from "../types";
import { brlFromCents, formatDate } from "../utils";
import { Metric } from "../components/Metric";
import { StatusPill } from "../components/StatusPill";
import { PixQrModal } from "../components/PixQrModal";
import { DEFAULT_SETTINGS } from "../data";

export default function Charges() {
  const [charges, setCharges] = useState<AnnualCharge[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [refYear, setRefYear] = useState(new Date().getFullYear());
  const [dueDate, setDueDate] = useState(() =>
    new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
  );
  const [generating, setGenerating] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedPix, setSelectedPix] = useState<AnnualCharge | null>(null);

  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listAllCharges(), getAppSettings()])
      .then(([c, s]) => {
        if (cancelled) return;
        setCharges(c);
        setSettings(s);
        setRefYear(s.reference_year || new Date().getFullYear());
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Erro ao carregar cobranças.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await generateAnnualCharges(refYear, dueDate);
      reload();
      if (res.created === 0 && res.updated === 0) {
        setFeedback(
          res.skippedPaid > 0
            ? `Todas as cobranças de ${refYear} já estão pagas (${res.skippedPaid}).`
            : "Nenhum participante aprovado encontrado para gerar cobranças.",
        );
      } else {
        setFeedback(
          `Ciclo ${refYear} atualizado: ${res.created} nova(s), ${res.updated} atualizada(s)${res.skippedPaid > 0 ? `, ${res.skippedPaid} já paga(s) mantida(s)` : ""}.`,
        );
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao gerar cobranças.");
    } finally {
      setGenerating(false);
    }
  };

  const handleStatus = async (id: number, status: ChargeStatus) => {
    try {
      await updateChargeStatus(id, status);
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao atualizar cobrança.");
    }
  };

  const handleOpenReceipt = async (receiptUrl: string) => {
    try {
      const signed = await getReceiptSignedUrl(receiptUrl);
      if (signed) window.open(signed, "_blank", "noopener,noreferrer");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não foi possível abrir o comprovante.");
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm("Remover esta cobrança?")) return;
    try {
      await deleteCharge(id);
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao remover cobrança.");
    }
  };

  const filtered = useMemo(() => {
    return charges.filter((c) => {
      const matchName =
        c.participant_name.toLowerCase().includes(query.toLowerCase()) ||
        String(c.reference_year).includes(query);
      if (!matchName) return false;
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      return true;
    });
  }, [charges, query, statusFilter]);

  const totalCents = charges.reduce((s, c) => s + c.total_cents, 0);
  const paidCharges = charges.filter((c) => c.status === "pago");
  const paidCents = paidCharges.reduce((s, c) => s + c.total_cents, 0);
  const pendingCharges = charges.filter(
    (c) => c.status === "pendente" || c.status === "aguardando_confirmacao",
  );
  const pendingCents = pendingCharges.reduce((s, c) => s + c.total_cents, 0);
  const overdueCharges = charges.filter((c) => c.status === "vencido");
  const overdueCents = overdueCharges.reduce((s, c) => s + c.total_cents, 0);

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">FINANCEIRO</p>
          <h1>Cobranças anuais</h1>
          <p className="muted">
            Consolida todos os serviços aprovados de cada amigo em 1 único PIX de anuidade.
          </p>
        </div>
        <div className="generate-controls">
          <input
            type="number"
            value={refYear}
            onChange={(e) => setRefYear(Number(e.target.value))}
            style={{ width: 82 }}
            aria-label="Ano de referência"
          />
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            aria-label="Data de vencimento"
          />
          <button className="primary-btn" onClick={handleGenerate} disabled={generating}>
            <Plus size={17} /> {generating ? "Gerando..." : "Gerar cobranças"}
          </button>
        </div>
      </div>

      {error && (
        <div className="login-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}
      {feedback && (
        <div className="success-banner" role="status" style={{ marginBottom: 16 }}>
          <Check size={15} /> {feedback}
        </div>
      )}

      <div className="metric-grid compact" aria-label="Resumo de cobranças">
        <Metric
          label="Total em cobranças"
          value={brlFromCents(totalCents)}
          detail={`${charges.length} cobrança${charges.length !== 1 ? "s" : ""} gerada${charges.length !== 1 ? "s" : ""}`}
          tone="blue"
          icon={WalletCards}
        />
        <Metric
          label="Recebido via PIX"
          value={brlFromCents(paidCents)}
          detail={`${paidCharges.length} paga${paidCharges.length !== 1 ? "s" : ""}`}
          tone="green"
          icon={Check}
        />
        <Metric
          label="Aguardando PIX"
          value={brlFromCents(pendingCents)}
          detail={
            pendingCharges.length > 0
              ? `${pendingCharges.length} pendente${pendingCharges.length !== 1 ? "s" : ""}`
              : "Nenhuma pendência"
          }
          tone="yellow"
          icon={CircleDollarSign}
        />
        <Metric
          label="Vencido"
          value={brlFromCents(overdueCents)}
          detail={overdueCharges.length > 0 ? `${overdueCharges.length} em atraso` : "Nenhuma vencida"}
          tone="red"
          icon={AlertCircle}
        />
      </div>

      <div className="panel table-wrap">
        <div className="table-heading">
          <div className="search">
            <Search size={17} />
            <input
              placeholder="Buscar por amigo ou ano..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Buscar cobrança"
            />
          </div>
          <select
            className="filter-btn"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filtrar por status"
          >
            <option value="all">Todos os status</option>
            <option value="pendente">Pendente</option>
            <option value="aguardando_confirmacao">Aguardando confirmação</option>
            <option value="pago">Pago</option>
            <option value="vencido">Vencido</option>
            <option value="isento">Isento</option>
          </select>
        </div>

        {loading ? (
          <p className="muted" style={{ textAlign: "center", padding: 40 }}>
            Carregando...
          </p>
        ) : filtered.length === 0 ? (
          <p className="muted" style={{ textAlign: "center", padding: 40 }}>
            Nenhuma cobrança registrada. Aprove solicitações dos amigos e clique em{" "}
            <b>Gerar cobranças</b>.
          </p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Participante</th>
                <th>Ciclo</th>
                <th>Serviços incluídos</th>
                <th>Vencimento</th>
                <th>Anuidade PIX</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="person">
                      <div className="person-avatar">
                        {c.participant_name
                          .split(" ")
                          .map((n) => n[0])
                          .slice(0, 2)
                          .join("")}
                      </div>
                      <div>
                        <strong>{c.participant_name}</strong>
                        {c.receipt_note && <small>Obs.: {c.receipt_note}</small>}
                      </div>
                    </div>
                  </td>
                  <td>Anuidade {c.reference_year}</td>
                  <td>
                    <div className="service-tags">
                      {c.items.map((it, idx) => (
                        <span key={`${c.id}-${it.service_id}-${idx}`} style={{ borderColor: "#cbd5e1" }}>
                          {it.service_name}
                          {it.months_charged < 12 ? ` (${it.months_charged}m)` : ""}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>{formatDate(c.due_date)}</td>
                  <td>
                    <b>{brlFromCents(c.total_cents)}</b>
                  </td>
                  <td>
                    <StatusPill status={c.status} />
                  </td>
                  <td>
                    <div className="row-actions">
                      {c.total_cents > 0 && c.status !== "pago" && (
                        <button
                          className="secondary-btn tiny-btn"
                          onClick={() => setSelectedPix(c)}
                          title="Gerar QR Code / Copia e Cola PIX"
                        >
                          <QrCode size={13} /> PIX
                        </button>
                      )}
                      {c.receipt_url && (
                        <button
                          className="secondary-btn tiny-btn"
                          onClick={() => handleOpenReceipt(c.receipt_url!)}
                          title="Abrir comprovante enviado"
                        >
                          <ExternalLink size={13} /> Comprovante
                        </button>
                      )}
                      {c.status !== "pago" && c.status !== "isento" && (
                        <button
                          className="approve"
                          onClick={() => handleStatus(c.id, "pago")}
                          title="Confirmar pagamento PIX em 1 clique"
                        >
                          <Check size={13} /> Confirmar
                        </button>
                      )}
                      {c.status === "pendente" && (
                        <button
                          className="reject"
                          onClick={() => handleStatus(c.id, "vencido")}
                          title="Marcar como vencido"
                        >
                          Vencido
                        </button>
                      )}
                      <button
                        className="more-btn danger"
                        onClick={() => handleDelete(c.id)}
                        aria-label={`Excluir cobrança de ${c.participant_name}`}
                        title="Excluir"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {selectedPix && (
        <PixQrModal
          title={`PIX de ${selectedPix.participant_name}`}
          subtitle={`Anuidade ${selectedPix.reference_year} · ${selectedPix.items.map((i) => i.service_name).join(", ")}`}
          amount={selectedPix.total_cents / 100}
          txid={selectedPix.pix_txid || `ASSINA${selectedPix.reference_year}C${selectedPix.id}`}
          description={`Anuidade ${selectedPix.reference_year}`}
          settings={settings}
          onClose={() => setSelectedPix(null)}
        />
      )}
    </>
  );
}
