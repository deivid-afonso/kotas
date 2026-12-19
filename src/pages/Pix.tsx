import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, CircleDollarSign, ExternalLink, RotateCcw, Save, Zap } from "lucide-react";
import { getAppSettings, updateAppSettings } from "../api/settings";
import { getReceiptSignedUrl, listAllCharges, updateChargeStatus } from "../api/charges";
import { ApiError } from "../api/client";
import { DEFAULT_SETTINGS } from "../data";
import type { AnnualCharge, AppSettings, PixKeyType } from "../types";
import { brlFromCents, formatDate, getPaidCents, getRemainingCents } from "../utils";
import { PixQrBox } from "../components/PixQrModal";
import { PaymentModal } from "../components/PaymentModal";
import { StatusPill } from "../components/StatusPill";

export default function Pix() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [pendingConfirm, setPendingConfirm] = useState<AnnualCharge[]>([]);
  const [selectedPayment, setSelectedPayment] = useState<AnnualCharge | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getAppSettings(), listAllCharges()])
      .then(([s, charges]) => {
        if (cancelled) return;
        setSettings(s);
        setPendingConfirm(charges.filter((c) => c.status === "aguardando_confirmacao"));
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Erro ao carregar dados PIX.");
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setError(null);
    try {
      const updated = await updateAppSettings(settings);
      setSettings(updated);
      setSavedMsg("Configurações PIX salvas! O QR Code e Copia e Cola já estão ativos para os amigos.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao salvar PIX.");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirm = async (id: number) => {
    try {
      await updateChargeStatus(id, "pago");
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao confirmar pagamento.");
    }
  };

  const handleReturnPending = async (charge: AnnualCharge) => {
    try {
      await updateChargeStatus(charge.id, getPaidCents(charge) > 0 ? "parcial" : "pendente");
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao devolver cobrança.");
    }
  };

  const handleOpenReceipt = async (receiptUrl: string) => {
    try {
      const url = await getReceiptSignedUrl(receiptUrl);
      if (url) window.open(url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao abrir comprovante.");
    }
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">FINANCEIRO · PIX DIRETO</p>
          <h1>Pagamentos PIX Direto</h1>
          <p className="muted">
            Configure sua chave PIX para gerar QR Code e Copia e Cola com valor exato da anuidade.
          </p>
        </div>
      </div>

      {error && (
        <div className="login-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}
      {savedMsg && (
        <div className="success-banner" role="status" style={{ marginBottom: 16 }}>
          <Check size={15} /> {savedMsg}
        </div>
      )}

      <div className="pix-card panel">
        <div className="pix-card-icon">
          <Zap size={24} />
        </div>
        <div>
          <h2>PIX Direto (Padrão Banco Central · BR Code)</h2>
          <p>
            {settings.pix_key
              ? `Chave configurada (${settings.pix_key_type}) · QR Code ativo`
              : "Informe sua chave PIX abaixo para habilitar os QR Codes nas cobranças dos amigos"}
          </p>
        </div>
        <span className="connected">
          <i style={{ background: settings.pix_key ? "#16a36b" : "#f59e0b" }} />
          {settings.pix_key ? "Ativo" : "Pendente"}
        </span>
      </div>

      <div className="content-grid">
        <form className="panel" style={{ padding: 22 }} onSubmit={handleSave}>
          <div className="panel-header" style={{ marginBottom: 18 }}>
            <div>
              <h2>Sua chave PIX e regras padrão</h2>
              <p>Esses dados são usados para montar o QR Code de cada cobrança anual.</p>
            </div>
          </div>
          <div className="form-grid">
            <label>
              Tipo da chave PIX
              <select
                value={settings.pix_key_type}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, pix_key_type: e.target.value as PixKeyType }))
                }
              >
                <option value="aleatoria">Chave aleatória (EVP)</option>
                <option value="email">E-mail</option>
                <option value="telefone">Telefone (com DDD)</option>
                <option value="cpf">CPF</option>
                <option value="cnpj">CNPJ</option>
              </select>
            </label>
            <label>
              Chave PIX
              <input
                placeholder="Ex.: seu@email.com ou chave aleatória"
                value={settings.pix_key}
                onChange={(e) => setSettings((prev) => ({ ...prev, pix_key: e.target.value }))}
              />
            </label>
            <label>
              Nome do recebedor (até 25 letras)
              <input
                maxLength={25}
                placeholder="Ex.: DEIVID AFONSO"
                value={settings.pix_receiver_name}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, pix_receiver_name: e.target.value }))
                }
              />
            </label>
            <label>
              Cidade do recebedor (até 15 letras)
              <input
                maxLength={15}
                placeholder="Ex.: SAO PAULO"
                value={settings.pix_receiver_city}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, pix_receiver_city: e.target.value }))
                }
              />
            </label>
            <label>
              Acréscimo padrão no cálculo (%)
              <input
                type="number"
                min={0}
                max={100}
                value={settings.default_safety_margin_pct}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    default_safety_margin_pct: Number(e.target.value) || 0,
                  }))
                }
              />
            </label>
            <label>
              Ano de referência padrão
              <input
                type="number"
                min={2024}
                max={2035}
                value={settings.reference_year}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    reference_year: Number(e.target.value) || new Date().getFullYear(),
                  }))
                }
              />
            </label>
            <label className="full">
              Link de pagamento PIX (opcional — editável a qualquer momento)
              <input
                type="url"
                placeholder="https://... (ex.: link PIX do seu banco, Nubank, PicPay ou Mercado Pago)"
                value={settings.pix_link}
                onChange={(e) => setSettings((prev) => ({ ...prev, pix_link: e.target.value }))}
              />
            </label>
          </div>
          <div style={{ marginTop: 18, display: "flex", justifyContent: "flex-end" }}>
            <button type="submit" className="primary-btn" disabled={saving}>
              <Save size={15} /> {saving ? "Salvando..." : "Salvar configurações PIX"}
            </button>
          </div>
        </form>

        <div className="panel" style={{ padding: 22 }}>
          <div className="panel-header" style={{ marginBottom: 16 }}>
            <div>
              <h2>Prévia do QR Code PIX</h2>
              <p>Teste de R$ 100,00 com sua chave configurada</p>
            </div>
          </div>
          <PixQrBox
            amount={100}
            txid={`ASSINA${settings.reference_year}TESTE`}
            description="Teste Assina"
            settings={settings}
            compact
          />
        </div>
      </div>

      <div className="panel table-wrap" style={{ marginTop: 18 }}>
        <div className="table-heading">
          <div>
            <h2 style={{ fontSize: 14, margin: 0 }}>Comprovantes aguardando confirmação</h2>
            <p className="muted" style={{ fontSize: 11, marginTop: 4 }}>
              Amigos que já fizeram o PIX e enviaram aviso ou comprovante
            </p>
          </div>
        </div>
        {pendingConfirm.length === 0 ? (
          <div className="pix-empty" style={{ padding: "42px 20px" }}>
            <div className="empty-icon">
              <Zap size={24} />
            </div>
            <h2>Nenhum comprovante aguardando análise</h2>
            <p>Quando um amigo enviar um comprovante PIX, ele aparecerá aqui para baixa em 1 clique.</p>
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Amigo</th>
                <th>Ciclo</th>
                <th>Valor PIX</th>
                <th>Vencimento</th>
                <th>Observação</th>
                <th>Status</th>
                <th>Ação</th>
              </tr>
            </thead>
            <tbody>
              {pendingConfirm.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.participant_name}</strong>
                  </td>
                  <td>Anuidade {c.reference_year}</td>
                  <td>
                    <b>{brlFromCents(getRemainingCents(c))}</b>
                    {getPaidCents(c) > 0 && (
                      <small className="muted" style={{ display: "block" }}>
                        de {brlFromCents(c.total_cents)}
                      </small>
                    )}
                  </td>
                  <td>{formatDate(c.due_date)}</td>
                  <td>{c.receipt_note || "—"}</td>
                  <td>
                    <StatusPill status={c.status} />
                  </td>
                  <td>
                    <div className="row-actions" style={{ flexWrap: "wrap" }}>
                      {c.receipt_url && (
                        <button
                          className="secondary-btn tiny-btn"
                          onClick={() => handleOpenReceipt(c.receipt_url!)}
                        >
                          <ExternalLink size={13} /> Comprovante
                        </button>
                      )}
                      <button
                        className="secondary-btn tiny-btn"
                        onClick={() => setSelectedPayment(c)}
                      >
                        <CircleDollarSign size={13} /> Parcial
                      </button>
                      <button className="approve" onClick={() => handleConfirm(c.id)}>
                        <Check size={14} /> Quitar
                      </button>
                      <button
                        className="reject"
                        onClick={() => handleReturnPending(c)}
                        title="Devolver para pendente/parcial"
                      >
                        <RotateCcw size={13} /> Devolver
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {selectedPayment && (
        <PaymentModal
          charge={selectedPayment}
          onClose={() => setSelectedPayment(null)}
          onUpdated={reload}
        />
      )}
    </>
  );
}
