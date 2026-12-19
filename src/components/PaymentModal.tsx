import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertCircle, CalendarDays, Check, Gift, History, PlusCircle, RotateCcw, Trash2, X } from "lucide-react";
import {
  deleteChargePayment,
  recordChargePayment,
  updateChargeInstallments,
  updateChargeStatus,
} from "../api/charges";
import { ApiError } from "../api/client";
import type { AnnualCharge, PaymentMethod } from "../types";
import {
  brlFromCents,
  buildInstallmentSchedule,
  formatDate,
  getPaidCents,
  getPaymentProgressPct,
  getRemainingCents,
  getTodayLocalIso,
  toCents,
} from "../utils";
import { StatusPill } from "./StatusPill";

interface PaymentModalProps {
  charge: AnnualCharge;
  onClose: () => void;
  onUpdated: () => void;
}

const METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: "PIX",
  dinheiro: "Dinheiro",
  ajuste: "Ajuste / Crédito",
  outro: "Outro",
};

export function PaymentModal({ charge, onClose, onUpdated }: PaymentModalProps) {
  const paidCents = getPaidCents(charge);
  const remainingCents = getRemainingCents(charge);
  const progressPct = getPaymentProgressPct(charge);

  const [amountStr, setAmountStr] = useState(
    remainingCents > 0 ? (remainingCents / 100).toFixed(2) : "",
  );
  const [method, setMethod] = useState<PaymentMethod>("pix");
  const [paidAt, setPaidAt] = useState(() => getTodayLocalIso());
  const [note, setNote] = useState("");
  const [savedInstallments, setSavedInstallments] = useState(
    Math.max(1, Math.min(12, charge.installment_count ?? 1)),
  );
  const [installmentsInput, setInstallmentsInput] = useState(
    Math.max(1, Math.min(12, charge.installment_count ?? 1)),
  );
  const [savingPlan, setSavingPlan] = useState(false);
  const [planFeedback, setPlanFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const schedule = useMemo(
    () => buildInstallmentSchedule({ ...charge, installment_count: savedInstallments }),
    [charge, savedInstallments],
  );
  const nextInstallment = schedule.find((item) => item.remaining_cents > 0) ?? null;

  const handleSaveInstallments = async () => {
    setSavingPlan(true);
    setError(null);
    setPlanFeedback(null);
    try {
      await updateChargeInstallments(charge.id, installmentsInput);
      setSavedInstallments(installmentsInput);
      setPlanFeedback(
        installmentsInput === 1
          ? "Parcelamento removido (cobrança voltou para à vista)."
          : `Parcelamento manual salvo em ${installmentsInput}x para ${charge.participant_name}.`,
      );
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao salvar parcelamento.");
    } finally {
      setSavingPlan(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleRecord = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = Number(amountStr.replace(",", "."));
    const cents = toCents(parsed);
    if (!Number.isFinite(parsed) || cents <= 0) {
      setError("Informe um valor maior que R$ 0,00.");
      return;
    }
    if (cents > remainingCents) {
      setError(`O valor não pode ultrapassar o saldo restante (${brlFromCents(remainingCents)}).`);
      return;
    }

    setSaving(true);
    try {
      await recordChargePayment(charge.id, {
        amount_cents: cents,
        method,
        paid_at: paidAt,
        note,
      });
      onUpdated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao registrar pagamento.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePayment = async (paymentId: number) => {
    if (!window.confirm("Estornar este lançamento? O saldo da cobrança será recalculado.")) return;
    setDeletingId(paymentId);
    setError(null);
    try {
      await deleteChargePayment(paymentId, charge.id);
      onUpdated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao estornar lançamento.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleRejectProof = async () => {
    setSaving(true);
    setError(null);
    try {
      const nextStatus = paidCents > 0 ? "parcial" : "pendente";
      await updateChargeStatus(charge.id, nextStatus);
      onUpdated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao devolver cobrança.");
    } finally {
      setSaving(false);
    }
  };

  const handleMarkExempt = async () => {
    if (!window.confirm(`Marcar a cobrança de ${charge.participant_name} como Isento (R$ 0)?`)) return;
    setSaving(true);
    setError(null);
    try {
      await updateChargeStatus(charge.id, "isento");
      onUpdated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao marcar como isento.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Pagamentos de ${charge.participant_name}`}
      onClick={onClose}
    >
      <div
        className="modal"
        style={{ width: "min(640px, 100%)", maxHeight: "92vh", overflowY: "auto" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">CONCILIAÇÃO · ANUIDADE {charge.reference_year}</p>
            <h2>{charge.participant_name}</h2>
          </div>
          <button className="close-btn" onClick={onClose} aria-label="Fechar">
            <X />
          </button>
        </div>

        <div className="payment-summary-strip">
          <div>
            <small>Total anual</small>
            <strong>{brlFromCents(charge.total_cents)}</strong>
          </div>
          <div>
            <small>Já pago</small>
            <strong className="positive">{brlFromCents(paidCents)}</strong>
          </div>
          <div>
            <small>Saldo restante</small>
            <strong className={remainingCents > 0 ? "negative" : "positive"}>
              {brlFromCents(remainingCents)}
            </strong>
          </div>
          <div style={{ textAlign: "right" }}>
            <StatusPill status={charge.status} />
            <small style={{ marginTop: 4 }}>{progressPct}% quitado</small>
          </div>
        </div>

        <div className="progress" style={{ marginBottom: 16 }}>
          <span style={{ width: `${progressPct}%`, background: progressPct === 100 ? "#16a36b" : "#4f46e5" }} />
        </div>

        {error && (
          <div className="login-error" role="alert">
            <AlertCircle size={15} /> {error}
          </div>
        )}
        {planFeedback && (
          <div className="success-banner" role="status" style={{ marginBottom: 14 }}>
            <Check size={14} /> {planFeedback}
          </div>
        )}

        {charge.status !== "isento" && charge.total_cents > 0 && (
          <div
            style={{
              padding: "12px 14px",
              borderRadius: 10,
              border: "1px solid var(--border)",
              background: "var(--surface-2, rgba(99, 102, 241, 0.04))",
              marginBottom: 16,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div>
                <p
                  className="detail-section-title"
                  style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}
                >
                  <CalendarDays size={13} /> Parcelamento manual (deste participante)
                </p>
                <small className="muted">
                  {installmentsInput === 1
                    ? `À vista: ${brlFromCents(charge.total_cents)}`
                    : `${installmentsInput}x de ${brlFromCents(Math.round(charge.total_cents / installmentsInput))}`}
                </small>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <select
                  aria-label="Número de parcelas"
                  value={installmentsInput}
                  onChange={(e) => setInstallmentsInput(Number(e.target.value))}
                  disabled={savingPlan}
                  style={{ width: "auto", minWidth: 130 }}
                >
                  <option value={1}>À vista (1x)</option>
                  {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
                    <option key={n} value={n}>
                      {n}x ({brlFromCents(Math.round(charge.total_cents / n))})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="secondary-btn tiny-btn"
                  onClick={handleSaveInstallments}
                  disabled={savingPlan || installmentsInput === savedInstallments}
                >
                  {savingPlan ? "Salvando..." : "Salvar"}
                </button>
              </div>
            </div>

            {schedule.length > 0 && (
              <div className="charge-items-list" style={{ marginTop: 10 }}>
                {schedule.map((inst) => (
                  <div className="charge-item-row" key={inst.number} style={{ alignItems: "center" }}>
                    <div>
                      <strong style={{ fontSize: 12 }}>
                        {inst.number}ª/{inst.total}ª parcela · {brlFromCents(inst.amount_cents)}
                      </strong>
                      <small className="muted" style={{ display: "block" }}>
                        Venc. {formatDate(inst.due_date)}
                        {inst.status === "parcial" &&
                          ` · Pago ${brlFromCents(inst.paid_cents)} · Falta ${brlFromCents(inst.remaining_cents)}`}
                      </small>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <StatusPill status={inst.status} />
                      {inst.remaining_cents > 0 && remainingCents > 0 && (
                        <button
                          type="button"
                          className="secondary-btn tiny-btn"
                          onClick={() => {
                            setAmountStr((inst.remaining_cents / 100).toFixed(2));
                            setNote(`${inst.number}ª/${inst.total}ª parcela`);
                          }}
                        >
                          Usar valor
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {charge.status === "aguardando_confirmacao" && (
          <div className="warning-note" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <span>
              Comprovante informado pelo participante
              {charge.receipt_note ? `: "${charge.receipt_note}"` : "."}
            </span>
            <button
              type="button"
              className="secondary-btn tiny-btn"
              onClick={handleRejectProof}
              disabled={saving}
            >
              <RotateCcw size={12} /> Devolver p/ {paidCents > 0 ? "parcial" : "pendente"}
            </button>
          </div>
        )}

        {remainingCents > 0 && (
          <form onSubmit={handleRecord} style={{ marginBottom: 20 }}>
            <div className="quick-fill-row">
              <span>Registrar pagamento (parcial ou total):</span>
              <div className="quick-fill-btns">
                {nextInstallment && (
                  <button
                    type="button"
                    className="secondary-btn tiny-btn"
                    onClick={() => {
                      setAmountStr((nextInstallment.remaining_cents / 100).toFixed(2));
                      setNote(`${nextInstallment.number}ª/${nextInstallment.total}ª parcela`);
                    }}
                  >
                    {nextInstallment.number}ª/{nextInstallment.total}ª parcela ({brlFromCents(nextInstallment.remaining_cents)})
                  </button>
                )}
                <button
                  type="button"
                  className="secondary-btn tiny-btn"
                  onClick={() => setAmountStr(((remainingCents / 2) / 100).toFixed(2))}
                >
                  50% ({brlFromCents(Math.round(remainingCents / 2))})
                </button>
                <button
                  type="button"
                  className="secondary-btn tiny-btn"
                  onClick={() => setAmountStr((remainingCents / 100).toFixed(2))}
                >
                  Quitar restante ({brlFromCents(remainingCents)})
                </button>
              </div>
            </div>

            <div className="form-grid">
              <label>
                Valor recebido (R$)
                <input
                  inputMode="decimal"
                  placeholder="0,00"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  required
                />
              </label>
              <label>
                Forma de pagamento
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                >
                  <option value="pix">PIX</option>
                  <option value="dinheiro">Dinheiro</option>
                  <option value="ajuste">Ajuste / Crédito</option>
                  <option value="outro">Outro</option>
                </select>
              </label>
              <label>
                Data do pagamento
                <input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
              </label>
              <label>
                Observação (opcional)
                <input
                  placeholder="Ex.: 1ª parcela PIX Nubank"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
            </div>

            <div style={{ marginTop: 14, display: "flex", justifyContent: "flex-end" }}>
              <button type="submit" className="primary-btn" disabled={saving}>
                <PlusCircle size={15} /> {saving ? "Registrando..." : "Registrar pagamento"}
              </button>
            </div>
          </form>
        )}

        <div>
          <p className="detail-section-title" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <History size={13} /> Histórico de pagamentos ({charge.payments.length})
          </p>
          {charge.payments.length === 0 ? (
            <p className="muted" style={{ fontSize: 12, padding: "10px 0" }}>
              {charge.status === "pago"
                ? `Quitado em ${formatDate(charge.paid_at ?? charge.created_at)} (antes do histórico de parcelas).`
                : "Nenhum pagamento parcial registrado ainda."}
            </p>
          ) : (
            <div className="charge-items-list">
              {charge.payments.map((p) => (
                <div className="charge-item-row" key={p.id}>
                  <div>
                    <strong className="positive" style={{ fontSize: 13 }}>
                      <Check size={12} style={{ verticalAlign: "-1px", marginRight: 4 }} />
                      {brlFromCents(p.amount_cents)}
                    </strong>
                    <small className="muted" style={{ display: "block", marginTop: 2 }}>
                      {METHOD_LABELS[p.method] ?? p.method} · {formatDate(p.paid_at)}
                      {p.note ? ` · ${p.note}` : ""}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="more-btn danger"
                    onClick={() => handleDeletePayment(p.id)}
                    disabled={deletingId === p.id}
                    title="Estornar lançamento"
                    aria-label="Estornar lançamento"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="modal-footer">
          {charge.status !== "isento" && paidCents === 0 && (
            <button
              type="button"
              className="secondary-btn"
              onClick={handleMarkExempt}
              disabled={saving}
              style={{ marginRight: "auto" }}
            >
              <Gift size={14} /> Marcar isento
            </button>
          )}
          <button type="button" className="secondary-btn" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
