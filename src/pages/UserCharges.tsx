import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { Check, CircleDollarSign, Clock, Upload, WalletCards } from "lucide-react";
import { listMyCharges, submitPaymentProof } from "../api/charges";
import { listMyRequests, type ServiceRequest } from "../api/requests";
import { listServices } from "../api/services";
import { getAppSettings } from "../api/settings";
import { ApiError } from "../api/client";
import { DEFAULT_SETTINGS } from "../data";
import type { AnnualCharge, AppSettings, Service } from "../types";
import { brl, brlFromCents, calcProportionalCents, formatDate, toCents } from "../utils";
import { Metric } from "../components/Metric";
import { StatusPill } from "../components/StatusPill";
import { PixQrBox } from "../components/PixQrModal";

export default function UserCharges() {
  const [charges, setCharges] = useState<AnnualCharge[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [noteByCharge, setNoteByCharge] = useState<Record<number, string>>({});
  const [fileByCharge, setFileByCharge] = useState<Record<number, File | null>>({});
  const [sendingId, setSendingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listMyCharges(), listMyRequests(), listServices(), getAppSettings()])
      .then(([c, r, svcs, s]) => {
        if (cancelled) return;
        setCharges(c);
        setRequests(r);
        setServices(svcs);
        setSettings(s);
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

  const approvedReqs = requests.filter((r) => r.status === "aprovado");
  const serviceMap = new Map(services.map((s) => [s.id, s]));

  const estimatedTotalCents = approvedReqs.reduce((sum, req) => {
    const svc = serviceMap.get(req.service_id);
    if (!svc || req.is_exempt) return sum;
    const base = req.custom_charge_cents ?? toCents(svc.chargeValue);
    return sum + calcProportionalCents(base, req.months_charged || 12);
  }, 0);

  const pendingCharge = charges.find(
    (c) => c.status === "pendente" || c.status === "vencido" || c.status === "aguardando_confirmacao",
  );
  const paidTotalCents = charges
    .filter((c) => c.status === "pago")
    .reduce((sum, c) => sum + c.total_cents, 0);

  const handleFileChange = (chargeId: number, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setFileByCharge((prev) => ({ ...prev, [chargeId]: file }));
  };

  const handleNotifyPaid = async (charge: AnnualCharge) => {
    setSendingId(charge.id);
    setError(null);
    setFeedback(null);
    try {
      await submitPaymentProof(
        charge.id,
        noteByCharge[charge.id] ?? "",
        fileByCharge[charge.id] ?? null,
      );
      setFeedback("Aviso de pagamento PIX enviado! Assim que o admin confirmar, o status mudará para Pago.");
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao enviar comprovante.");
    } finally {
      setSendingId(null);
    }
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">FINANCEIRO · SOMENTE PIX ANUAL</p>
          <h1>Minhas cobranças</h1>
          <p className="muted">
            Pague sua anuidade consolidada por PIX com taxa zero usando o QR Code ou Copia e Cola.
          </p>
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

      <div className="metric-grid compact" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
        <Metric
          label="Serviços aprovados"
          value={String(approvedReqs.length)}
          detail={approvedReqs.length > 0 ? "Ativos na sua anuidade" : "Nenhum serviço aprovado"}
          tone="blue"
          icon={WalletCards}
        />
        <Metric
          label="Total anual estimado"
          value={brlFromCents(pendingCharge ? pendingCharge.total_cents : estimatedTotalCents)}
          detail="Pagamento único anual via PIX"
          tone="yellow"
          icon={CircleDollarSign}
        />
        <Metric
          label="Total já pago"
          value={brlFromCents(paidTotalCents)}
          detail={paidTotalCents > 0 ? "Confirmado pelo admin" : "Nenhum pagamento confirmado"}
          tone="green"
          icon={Check}
        />
      </div>

      {loading ? (
        <p className="muted" style={{ textAlign: "center", padding: 40 }}>
          Carregando...
        </p>
      ) : (
        <>
          {charges.map((c) => (
            <div className="panel" key={c.id} style={{ padding: 22, marginBottom: 18 }}>
              <div className="panel-header" style={{ marginBottom: 16 }}>
                <div>
                  <h2>
                    Cobrança Anuidade {c.reference_year} · {brlFromCents(c.total_cents)}
                  </h2>
                  <p>
                    Vencimento em {formatDate(c.due_date)} · {c.items.length} serviço
                    {c.items.length !== 1 ? "s" : ""}
                  </p>
                </div>
                <StatusPill status={c.status} />
              </div>

              <div className="charge-items-list">
                {c.items.map((it, idx) => (
                  <div className="charge-item-row" key={`${c.id}-${it.service_id}-${idx}`}>
                    <span>
                      <b>{it.service_name}</b>
                      {it.adjustment_reason && (
                        <small className="muted"> · {it.adjustment_reason}</small>
                      )}
                    </span>
                    <b>{brlFromCents(it.base_cents + it.adjustment_cents)}</b>
                  </div>
                ))}
              </div>

              {(c.status === "pendente" || c.status === "vencido") && c.total_cents > 0 && (
                <div style={{ marginTop: 18 }}>
                  <PixQrBox
                    amount={c.total_cents / 100}
                    txid={c.pix_txid || `ASSINA${c.reference_year}C${c.id}`}
                    description={`Anuidade ${c.reference_year}`}
                    settings={settings}
                  />
                  <div className="proof-box">
                    <h3>Já fez o PIX? Avise o administrador</h3>
                    <div className="proof-form">
                      <input
                        placeholder="Observação opcional (ex.: pago pelo Nubank)"
                        value={noteByCharge[c.id] ?? ""}
                        onChange={(e) =>
                          setNoteByCharge((prev) => ({ ...prev, [c.id]: e.target.value }))
                        }
                      />
                      <label className="secondary-btn" style={{ cursor: "pointer" }}>
                        <Upload size={14} />
                        {fileByCharge[c.id]
                          ? fileByCharge[c.id]!.name.slice(0, 20)
                          : "Anexar comprovante (opcional)"}
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          onChange={(e) => handleFileChange(c.id, e)}
                          style={{ display: "none" }}
                        />
                      </label>
                      <button
                        type="button"
                        className="primary-btn"
                        onClick={() => handleNotifyPaid(c)}
                        disabled={sendingId === c.id}
                      >
                        <Check size={14} />
                        {sendingId === c.id ? "Enviando..." : "Já paguei via PIX"}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {c.status === "aguardando_confirmacao" && (
                <div className="warning-note" style={{ marginTop: 14, marginBottom: 0 }}>
                  <Clock size={15} />
                  <span>
                    Pagamento informado! Aguardando confirmação do administrador.
                    {c.receipt_note ? ` Observação: "${c.receipt_note}"` : ""}
                  </span>
                </div>
              )}

              {c.status === "pago" && (
                <div className="success-banner" style={{ marginTop: 14 }}>
                  <Check size={15} /> Pagamento confirmado
                  {c.paid_at ? ` em ${formatDate(c.paid_at)}` : ""}! Obrigado.
                </div>
              )}
            </div>
          ))}

          {charges.length === 0 && (
            <div className="panel table-wrap">
              <div className="table-heading">
                <div>
                  <h2 style={{ fontSize: 14, margin: 0 }}>Previsão das suas assinaturas aprovadas</h2>
                  <p className="muted" style={{ fontSize: 11, marginTop: 4 }}>
                    Assim que o administrador gerar a cobrança do ciclo, o QR Code PIX aparecerá aqui.
                  </p>
                </div>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Serviço</th>
                    <th>Plano</th>
                    <th>Renovação</th>
                    <th>Regra</th>
                    <th>Valor anual</th>
                  </tr>
                </thead>
                <tbody>
                  {approvedReqs.map((r) => {
                    const s = serviceMap.get(r.service_id);
                    if (!s) return null;
                    const valueCents = r.is_exempt
                      ? 0
                      : calcProportionalCents(
                          r.custom_charge_cents ?? toCents(s.chargeValue),
                          r.months_charged || 12,
                        );
                    return (
                      <tr key={r.id}>
                        <td>
                          <div className="person">
                            <div className="service-logo" style={{ background: s.color }}>
                              {s.name[0]}
                            </div>
                            <strong>{s.name}</strong>
                          </div>
                        </td>
                        <td>{s.plan}</td>
                        <td>{formatDate(s.renewsAt)}</td>
                        <td>
                          {r.is_exempt
                            ? "Isento (R$ 0)"
                            : r.months_charged < 12
                              ? `Proporcional (${r.months_charged}m)`
                              : "Anuidade cheia"}
                        </td>
                        <td>
                          <b>{brlFromCents(valueCents)}</b>
                        </td>
                      </tr>
                    );
                  })}
                  {approvedReqs.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ textAlign: "center", padding: 40 }}>
                        <span className="muted">
                          Você ainda não tem assinaturas aprovadas. Solicite um serviço no catálogo!
                        </span>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              {approvedReqs.length > 0 && estimatedTotalCents > 0 && settings.pix_key && (
                <div style={{ padding: 20, borderTop: "1px solid #eef0f4" }}>
                  <p className="muted" style={{ marginBottom: 12 }}>
                    Prévia do valor estimado: <b>{brl(estimatedTotalCents / 100)}</b> (aguarde a emissão oficial da cobrança pelo admin).
                  </p>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}
