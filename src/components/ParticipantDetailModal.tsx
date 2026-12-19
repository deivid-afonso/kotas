import { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  CircleDollarSign,
  Clock,
  History,
  MessageCircle,
  Plus,
  QrCode,
  Trash2,
  WalletCards,
  X,
} from "lucide-react";
import { deleteChargePayment, markServicePaidInCharge } from "../api/charges";
import { ApiError } from "../api/client";
import { adminAssignToGroup, adminMoveGroup, updateRequestStatus, type ServiceRequest } from "../api/requests";
import type { RegisteredUser } from "../api/users";
import { generatePixBrCode } from "../lib/pix";
import type { AnnualCharge, AppSettings, Service } from "../types";
import {
  brlFromCents,
  buildChargePixTxid,
  buildInstallmentSchedule,
  buildWhatsAppUrl,
  calcProportionalCents,
  formatDate,
  formatServiceDisplayName,
  getPaidCents,
  getPaymentProgressPct,
  getRemainingCents,
  isServicePaidInCharge,
  toCents,
} from "../utils";
import { StatusPill } from "./StatusPill";

interface ParticipantDetailModalProps {
  user: RegisteredUser;
  requests: ServiceRequest[];
  services: Service[];
  charges: AnnualCharge[];
  settings: AppSettings;
  refYear: number;
  onClose: () => void;
  onUpdated: () => void;
  onOpenPaymentModal: (charge: AnnualCharge) => void;
  onOpenPixModal: (charge: AnnualCharge) => void;
}

export function ParticipantDetailModal({
  user,
  requests,
  services,
  charges,
  settings,
  refYear,
  onClose,
  onUpdated,
  onOpenPaymentModal,
  onOpenPixModal,
}: ParticipantDetailModalProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [assignServiceId, setAssignServiceId] = useState("");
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

  const approvedServiceIds = new Set(approvedReqs.map((r) => r.service_id));
  const assignableServices = services.filter((s) => !approvedServiceIds.has(s.id));

  const handleAssignToGroup = async () => {
    const svcId = Number(assignServiceId);
    const svc = services.find((s) => s.id === svcId);
    if (!svc) return;
    const displayName = formatServiceDisplayName(svc, services);
    setBusyKey("assign-group");
    setError(null);
    setFeedback(null);
    try {
      await adminAssignToGroup({
        userId: user.id,
        serviceId: svc.id,
        serviceName: displayName,
        monthsCharged: 12,
        isExempt: false,
      });
      setAssignServiceId("");
      setFeedback(`${user.name} alocado(a) em ${displayName}!`);
      onUpdated();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao alocar no grupo.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleMoveGroup = async (req: ServiceRequest, targetServiceId: number) => {
    const targetSvc = services.find((s) => s.id === targetServiceId);
    if (!targetSvc) return;
    const targetName = formatServiceDisplayName(targetSvc, services);
    setBusyKey(`move-${req.id}`);
    setError(null);
    setFeedback(null);
    try {
      await adminMoveGroup(req.id, targetSvc.id, targetName);
      setFeedback(`${user.name} movido(a) para ${targetName}.`);
      onUpdated();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao mover de grupo.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemoveFromGroup = async (req: ServiceRequest, label: string) => {
    if (!window.confirm(`Remover ${user.name} do grupo "${label}"?`)) return;
    setBusyKey(`rem-${req.id}`);
    setError(null);
    setFeedback(null);
    try {
      await updateRequestStatus(req.id, { status: "recusado" });
      setFeedback(`${user.name} removido(a) de ${label}.`);
      onUpdated();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao remover do grupo.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleMarkServicePaid = async (req: ServiceRequest) => {
    setBusyKey(`svc-${req.id}`);
    setError(null);
    setFeedback(null);
    try {
      const res = await markServicePaidInCharge({
        userId: user.id,
        serviceId: req.service_id,
        serviceName: req.service_name,
        referenceYear: refYear,
      });
      setFeedback(
        res.alreadyPaid
          ? `${req.service_name} já consta como Pago.`
          : `${req.service_name} (${brlFromCents(res.amountCents)}) marcado como Pago! Os demais serviços permanecem com seu status individual.`,
      );
      onUpdated();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao marcar serviço como pago.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleWhatsApp = async () => {
    if (!activeCharge || remainingCents <= 0) return;
    const nextInst = schedule.find((i) => i.remaining_cents > 0) ?? null;
    const pixAmountCents = nextInst ? nextInst.remaining_cents : remainingCents;
    const txid = buildChargePixTxid(activeCharge);
    const pixCode = settings.pix_key
      ? generatePixBrCode({
          pixKey: settings.pix_key,
          keyType: settings.pix_key_type,
          receiverName: settings.pix_receiver_name,
          receiverCity: settings.pix_receiver_city,
          amount: pixAmountCents / 100,
          txid,
          description: nextInst
            ? `Parcela ${nextInst.number}/${nextInst.total} ${activeCharge.reference_year}`
            : `Anuidade ${activeCharge.reference_year}`,
        })
      : "";
    const pendingNames = serviceRows
      .filter((s) => s.rowStatus === "pendente")
      .map((s) => s.req.service_name)
      .join(", ");
    const lines = [
      `Olá ${user.name.split(" ")[0]}! Tudo bem?`,
      `Passando o resumo da sua anuidade ${activeCharge.reference_year} no Assina${pendingNames ? ` (pendente: ${pendingNames})` : ""}:`,
      paidCents > 0
        ? `• Total: ${brlFromCents(activeCharge.total_cents)} | Já pago: ${brlFromCents(paidCents)} | *Saldo restante: ${brlFromCents(remainingCents)}*`
        : `• *Valor anual: ${brlFromCents(remainingCents)}*`,
      nextInst
        ? `• *Parcelamento (${nextInst.total}x):* Próxima parcela ${nextInst.number}ª/${nextInst.total}ª de *${brlFromCents(nextInst.remaining_cents)}* (venc. ${formatDate(nextInst.due_date)})`
        : `• Vencimento: ${formatDate(activeCharge.due_date)}`,
    ];
    if (pixCode) lines.push("", "PIX Copia e Cola (valor exato):", pixCode);
    if (settings.pix_link && /^https?:\/\//i.test(settings.pix_link.trim())) {
      lines.push("", `Link PIX: ${settings.pix_link.trim()}`);
    }
    const msg = lines.join("\n");
    const url = buildWhatsAppUrl(user.phone, msg);
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    try {
      await navigator.clipboard.writeText(msg);
      setFeedback(`Mensagem de cobrança de ${user.name} copiada (sem WhatsApp cadastrado).`);
    } catch {
      setError("Não foi possível copiar a mensagem automaticamente.");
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
              {serviceRows.map(({ req, color, amountCents, rowStatus }) => {
                const svc = serviceById.get(req.service_id);
                const label = svc ? formatServiceDisplayName(svc, services) : req.service_name;
                const siblingGroups = svc
                  ? services.filter(
                      (s) =>
                        s.id !== svc.id &&
                        s.name.trim().toLowerCase() === svc.name.trim().toLowerCase(),
                    )
                  : [];

                return (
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
                      <strong style={{ fontSize: 13 }}>{label}</strong>
                      <small className="muted" style={{ display: "block" }}>
                        {req.is_exempt
                          ? "Isento (R$ 0)"
                          : req.months_charged < 12
                            ? `Proporcional (${req.months_charged}/12m) · ${brlFromCents(amountCents)}`
                            : `Anuidade cheia · ${brlFromCents(amountCents)}`}
                      </small>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <StatusPill status={rowStatus} />
                    {rowStatus === "pendente" && amountCents > 0 && remainingCents > 0 && (
                      <button
                        type="button"
                        className="approve"
                        onClick={() => handleMarkServicePaid(req)}
                        disabled={busyKey === `svc-${req.id}`}
                        title={`Marcar somente ${label} como pago`}
                      >
                        <CircleDollarSign size={12} />{" "}
                        {busyKey === `svc-${req.id}` ? "..." : "Marcar pago"}
                      </button>
                    )}
                    {siblingGroups.length > 0 && (
                      <select
                        aria-label={`Mover ${label} para outro grupo`}
                        defaultValue=""
                        disabled={busyKey === `move-${req.id}`}
                        onChange={(e) => {
                          const nextId = Number(e.target.value);
                          if (nextId) handleMoveGroup(req, nextId);
                          e.target.value = "";
                        }}
                        style={{ width: "auto", fontSize: 11, padding: "4px 8px" }}
                      >
                        <option value="">Mover...</option>
                        {siblingGroups.map((g) => (
                          <option key={g.id} value={g.id}>
                            → {formatServiceDisplayName(g, services)}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      className="more-btn danger"
                      onClick={() => handleRemoveFromGroup(req, label)}
                      disabled={busyKey === `rem-${req.id}`}
                      title={`Remover de ${label}`}
                      aria-label={`Remover de ${label}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}

          {assignableServices.length > 0 && (
            <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap", alignItems: "center" }}>
              <select
                aria-label="Adicionar participante a um grupo"
                value={assignServiceId}
                onChange={(e) => setAssignServiceId(e.target.value)}
                style={{ flex: "1 1 220px" }}
              >
                <option value="">+ Alocar em outro grupo...</option>
                {assignableServices.map((s) => (
                  <option key={s.id} value={s.id}>
                    {formatServiceDisplayName(s, services)}
                    {s.isOpen === false ? " (Fechado)" : ""}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="secondary-btn tiny-btn"
                onClick={handleAssignToGroup}
                disabled={!assignServiceId || busyKey === "assign-group"}
              >
                <Plus size={12} /> {busyKey === "assign-group" ? "Alocando..." : "Adicionar"}
              </button>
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

        <div className="modal-footer" style={{ flexWrap: "wrap", gap: 8 }}>
          {activeCharge && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginRight: "auto" }}>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => onOpenPaymentModal(activeCharge)}
              >
                <CircleDollarSign size={14} /> Parcelas / Baixa
              </button>
              {remainingCents > 0 && (
                <>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => onOpenPixModal(activeCharge)}
                  >
                    <QrCode size={14} /> QR PIX
                  </button>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={handleWhatsApp}
                  >
                    <MessageCircle size={14} /> WhatsApp
                  </button>
                </>
              )}
            </div>
          )}
          <button type="button" className="secondary-btn" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
