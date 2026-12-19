import { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  CircleDollarSign,
  Clock,
  History,
  Trash2,
  WalletCards,
  X,
} from "lucide-react";
import {
  deleteChargePayment,
  generateAnnualCharges,
  listAllCharges,
  recordChargePayment,
} from "../api/charges";
import { ApiError } from "../api/client";
import type { ServiceRequest } from "../api/requests";
import type { RegisteredUser } from "../api/users";
import type { AnnualCharge, Service } from "../types";
import {
  brlFromCents,
  buildInstallmentSchedule,
  buildServicePaymentTag,
  calcProportionalCents,
  formatDate,
  getPaidCents,
  getPaymentProgressPct,
  getRemainingCents,
  isServicePaidInCharge,
  toCents,
} from "../utils";
import { StatusPill } from "./StatusPill";

function defaultDueDateISO(): string {
  return new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
}

interface ParticipantDetailModalProps {
  user: RegisteredUser;
  requests: ServiceRequest[];
  services: Service[];
  charges: AnnualCharge[];
  refYear: number;
  onClose: () => void;
  onUpdated: () => void;
  onOpenPaymentModal: (charge: AnnualCharge) => void;
}

export function ParticipantDetailModal({
  user,
  requests,
  services,
  charges,
  refYear,
  onClose,
  onUpdated,
  onOpenPaymentModal,
}: ParticipantDetailModalProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const serviceById = new Map(services.map((s) => [s.id, s]));
  const approvedReqs = requests.filter((r) => r.status === "aprovado");
  const pendingReqs = requests.filter((r) => r.status === "solicitado");

  const activeCharge =
    charges.find((c) => c.reference_year === refYear) ?? charges[0] ?? undefined;

  const estimatedAnnualCents = approvedReqs.reduce((sum, r) => {
    const svc = serviceById.get(r.service_id);
    if (!svc || r.is_exempt) return sum;
    return (
      sum +
      calcProportionalCents(r.custom_charge_cents ?? toCents(svc.chargeValue), r.months_charged || 12)
    );
  }, 0);

  const totalCents = activeCharge ? activeCharge.total_cents : estimatedAnnualCents;
  const paidCents = activeCharge ? getPaidCents(activeCharge) : 0;
  const remainingCents = activeCharge ? getRemainingCents(activeCharge) : estimatedAnnualCents;
  const progressPct = activeCharge ? getPaymentProgressPct(activeCharge) : 0;
  const schedule = activeCharge ? buildInstallmentSchedule(activeCharge) : [];

  const serviceRows = approvedReqs.map((r) => {
    const svc = serviceById.get(r.service_id);
    const chargeItem = activeCharge?.items.find((it) => it.service_id === r.service_id);
    const amountCents = r.is_exempt
      ? 0
      : chargeItem
        ? chargeItem.base_cents + chargeItem.adjustment_cents
        : svc
          ? calcProportionalCents(r.custom_charge_cents ?? toCents(svc.chargeValue), r.months_charged || 12)
          : 0;
    const isPaid = !r.is_exempt && isServicePaidInCharge(activeCharge, r.service_id, r.service_name);
    const rowStatus: "isento" | "pago" | "pendente" = r.is_exempt
      ? "isento"
      : isPaid
        ? "pago"
        : "pendente";

    return {
      req: r,
      color: svc?.color ?? "#6366f1",
      amountCents,
      rowStatus,
    };
  });

  const paidServicesCount = serviceRows.filter((s) => s.rowStatus === "pago").length;
  const pendingServicesCount = serviceRows.filter((s) => s.rowStatus === "pendente").length;

  const handleMarkServicePaid = async (req: ServiceRequest, amountCents: number) => {
    setBusyKey(`svc-${req.id}`);
    setError(null);
    setFeedback(null);
    try {
      let target: AnnualCharge | undefined = activeCharge;
      if (!target || !target.items.some((it) => it.service_id === req.service_id)) {
        await generateAnnualCharges(refYear, defaultDueDateISO());
        const updatedCharges = await listAllCharges();
        target =
          updatedCharges.find((c) => c.user_id === user.id && c.reference_year === refYear) ??
          updatedCharges.find((c) => c.user_id === user.id);
      }
      if (!target) {
        throw new ApiError(400, "Não foi possível gerar ou localizar a cobrança deste participante.");
      }

      const remaining = getRemainingCents(target);
      const amountToPay = Math.min(amountCents, remaining);
      if (amountToPay <= 0) {
        throw new ApiError(400, "Não há saldo restante para lançar este serviço.");
      }

      await recordChargePayment(target.id, {
        amount_cents: amountToPay,
        method: "pix",
        note: buildServicePaymentTag(req.service_id, req.service_name),
      });

      setFeedback(
        `${req.service_name} (${brlFromCents(amountToPay)}) marcado como Pago! Os demais serviços permanecem com seu status individual.`,
      );
      onUpdated();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao marcar serviço como pago.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleReversePayment = async (paymentId: number) => {
    if (!activeCharge) return;
    if (!window.confirm("Estornar este lançamento? O saldo e o status dos serviços serão recalculados.")) {
      return;
    }
    setBusyKey(`pay-${paymentId}`);
    setError(null);
    setFeedback(null);
    try {
      await deleteChargePayment(paymentId, activeCharge.id);
      setFeedback("Lançamento estornado com sucesso!");
      onUpdated();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao estornar lançamento.");
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Detalhes de ${user.name}`}
      onClick={onClose}
    >
      <div
        className="modal"
        style={{ width: "min(680px, 100%)", maxHeight: "92vh", overflowY: "auto" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">DETALHE DO PARTICIPANTE · ANUIDADE {activeCharge?.reference_year ?? refYear}</p>
            <h2>
              {user.name} {user.role === "admin" && <small className="margin-badge">Admin</small>}
            </h2>
            <small className="muted">
              {user.email}
              {user.phone ? ` · ${user.phone}` : ""}
            </small>
          </div>
          <button className="close-btn" onClick={onClose} aria-label="Fechar">
            <X />
          </button>
        </div>

        <div className="payment-summary-strip">
          <div>
            <small>Serviços ativos</small>
            <strong>{approvedReqs.length}</strong>
            <small className="muted">
              {paidServicesCount} pago{paidServicesCount !== 1 ? "s" : ""} · {pendingServicesCount} pendente
              {pendingServicesCount !== 1 ? "s" : ""}
            </small>
          </div>
          <div>
            <small>Total anual</small>
            <strong>{brlFromCents(totalCents)}</strong>
          </div>
          <div>
            <small>Já pago</small>
            <strong className="positive">{brlFromCents(paidCents)}</strong>
          </div>
          <div>
            <small>Pendente</small>
            <strong className={remainingCents > 0 ? "negative" : "positive"}>
              {brlFromCents(remainingCents)}
            </strong>
          </div>
        </div>

        {totalCents > 0 && (
          <div style={{ marginBottom: 16 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 6,
                fontSize: 12,
              }}
            >
              <span className="muted">
                Progresso da anuidade ({progressPct}% quitado)
                {schedule.length > 0 ? ` · Parcelado em ${schedule.length}x` : ""}
              </span>
              {activeCharge && <StatusPill status={activeCharge.status} />}
            </div>
            <div className="progress">
              <span
                style={{
                  width: `${progressPct}%`,
                  background: progressPct === 100 ? "#16a36b" : "#6366f1",
                }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="login-error" role="alert" style={{ marginBottom: 12 }}>
            <AlertCircle size={15} /> {error}
          </div>
        )}
        {feedback && (
          <div className="success-banner" role="status" style={{ marginBottom: 12 }}>
            <Check size={14} /> {feedback}
          </div>
        )}

        <div style={{ marginBottom: 18 }}>
          <p className="detail-section-title" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <WalletCards size={13} /> Serviços ativos ({serviceRows.length})
          </p>
          {serviceRows.length === 0 ? (
            <p className="muted" style={{ fontSize: 12, padding: "8px 0" }}>
              Nenhum serviço aprovado para este participante.
            </p>
          ) : (
            <div className="charge-items-list">
              {serviceRows.map(({ req, color, amountCents, rowStatus }) => (
                <div className="charge-item-row" key={req.id} style={{ alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: "50%",
                        background: color,
                        flexShrink: 0,
                      }}
                    />
                    <div>
                      <strong style={{ fontSize: 13 }}>{req.service_name}</strong>
                      <small className="muted" style={{ display: "block" }}>
                        {req.is_exempt
                          ? "Isento (R$ 0)"
                          : req.months_charged < 12
                            ? `Proporcional (${req.months_charged}/12m) · ${brlFromCents(amountCents)}`
                            : `Anuidade cheia · ${brlFromCents(amountCents)}`}
                      </small>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <StatusPill status={rowStatus} />
                    {rowStatus === "pendente" && amountCents > 0 && remainingCents > 0 && (
                      <button
                        type="button"
                        className="approve"
                        onClick={() => handleMarkServicePaid(req, amountCents)}
                        disabled={busyKey === `svc-${req.id}`}
                        title={`Marcar somente ${req.service_name} como pago`}
                      >
                        <CircleDollarSign size={12} />{" "}
                        {busyKey === `svc-${req.id}` ? "..." : "Marcar pago"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {pendingReqs.length > 0 && (
          <div style={{ marginBottom: 18 }}>
            <p className="detail-section-title" style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Clock size={13} /> Aguardando aprovação ({pendingReqs.length})
            </p>
            <div className="charge-items-list">
              {pendingReqs.map((r) => {
                const svc = serviceById.get(r.service_id);
                return (
                  <div className="charge-item-row" key={r.id}>
                    <span>
                      <b>{r.service_name}</b>
                      <small className="muted"> · solicitado em {formatDate(r.created_at)}</small>
                    </span>
                    <StatusPill status="solicitado" />
                    {svc && <b>{brlFromCents(toCents(svc.chargeValue))}</b>}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeCharge && (
          <div>
            <p className="detail-section-title" style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <History size={13} /> Pagamentos registrados ({activeCharge.payments.length})
            </p>
            {activeCharge.payments.length === 0 ? (
              <p className="muted" style={{ fontSize: 12, padding: "6px 0" }}>
                {activeCharge.status === "pago"
                  ? `Quitado em ${formatDate(activeCharge.paid_at ?? activeCharge.created_at)}.`
                  : "Nenhum pagamento registrado ainda."}
              </p>
            ) : (
              <div className="charge-items-list">
                {activeCharge.payments.map((p) => (
                  <div className="charge-item-row" key={p.id}>
                    <div>
                      <strong className="positive" style={{ fontSize: 13 }}>
                        {brlFromCents(p.amount_cents)}
                      </strong>
                      <small className="muted" style={{ display: "block" }}>
                        {formatDate(p.paid_at)}
                        {p.note ? ` · ${p.note}` : ""}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="more-btn danger"
                      onClick={() => handleReversePayment(p.id)}
                      disabled={busyKey === `pay-${p.id}`}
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
        )}

        <div className="modal-footer">
          {activeCharge && (
            <button
              type="button"
              className="secondary-btn"
              onClick={() => onOpenPaymentModal(activeCharge)}
              style={{ marginRight: "auto" }}
            >
              <CircleDollarSign size={14} /> Parcelas / Pagamento manual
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
