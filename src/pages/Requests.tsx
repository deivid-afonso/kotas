import { useCallback, useEffect, useState } from "react";
import { Check, CircleDollarSign, Gift, Search, Users, X } from "lucide-react";
import { StatusPill } from "../components/StatusPill";
import { listAllRequests, updateRequestStatus, type ServiceRequest } from "../api/requests";
import { generateAnnualCharges, listAllCharges, recordChargePayment } from "../api/charges";
import { listServices } from "../api/services";
import { getAppSettings } from "../api/settings";
import { ApiError } from "../api/client";
import type { AnnualCharge, Service } from "../types";
import {
  brlFromCents,
  buildServicePaymentTag,
  calcProportionalCents,
  getRemainingCents,
  isServicePaidInCharge,
  toCents,
} from "../utils";

function defaultDueDateISO(): string {
  return new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
}

export default function Requests() {
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [charges, setCharges] = useState<AnnualCharge[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [refYear, setRefYear] = useState(() => new Date().getFullYear());
  const [monthsByReq, setMonthsByReq] = useState<Record<number, number>>({});
  const [exemptByReq, setExemptByReq] = useState<Record<number, boolean>>({});
  const [paidByReq, setPaidByReq] = useState<Record<number, boolean>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "pendentes" | "aprovados" | "pagos" | "em_aberto"
  >("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listAllRequests(), listAllCharges(), listServices(), getAppSettings()])
      .then(([rows, ch, svcs, settings]) => {
        if (cancelled) return;
        setRequests(rows);
        setCharges(ch);
        setServices(svcs);
        setRefYear(settings.reference_year || new Date().getFullYear());
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Erro ao carregar solicitações.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const pending = requests.filter((r) => r.status === "solicitado").length;

  const serviceById = new Map(services.map((s) => [s.id, s]));

  const findUserCharge = (userId: string) =>
    charges.find((c) => c.user_id === userId && c.reference_year === refYear) ??
    charges.find((c) => c.user_id === userId);

  const markServiceAsPaid = async (req: ServiceRequest, monthsOverride?: number) => {
    let target = findUserCharge(req.user_id);
    if (!target || !target.items.some((it) => it.service_id === req.service_id)) {
      await generateAnnualCharges(refYear, defaultDueDateISO());
      const updatedCharges = await listAllCharges();
      target =
        updatedCharges.find((c) => c.user_id === req.user_id && c.reference_year === refYear) ??
        updatedCharges.find((c) => c.user_id === req.user_id);
    }
    if (!target) {
      throw new ApiError(400, "Não foi possível localizar a cobrança deste participante.");
    }
    if (isServicePaidInCharge(target, req.service_id, req.service_name)) {
      setFeedback(`${req.service_name} de ${req.user_name ?? target.participant_name} já consta como Pago.`);
      return;
    }

    const item = target.items.find((it) => it.service_id === req.service_id);
    const svc = serviceById.get(req.service_id);
    const months = monthsOverride ?? req.months_charged ?? 12;
    const serviceCents = item
      ? item.base_cents + item.adjustment_cents
      : svc
        ? calcProportionalCents(req.custom_charge_cents ?? toCents(svc.chargeValue), months)
        : 0;

    const remaining = getRemainingCents(target);
    const amountToPay = Math.min(serviceCents, remaining);
    if (amountToPay <= 0) {
      throw new ApiError(
        400,
        "Não há saldo restante ou valor válido para lançar o pagamento deste serviço.",
      );
    }

    await recordChargePayment(target.id, {
      amount_cents: amountToPay,
      method: "pix",
      note: buildServicePaymentTag(req.service_id, req.service_name),
    });

    const fullySettled = amountToPay >= remaining;
    setFeedback(
      `${req.service_name} (${brlFromCents(amountToPay)}) de ${req.user_name ?? target.participant_name} marcado como Pago!${
        fullySettled ? " Anuidade quitada." : " Demais serviços continuam pendentes (cobrança parcial)."
      }`,
    );
  };

  const handleApprove = async (req: ServiceRequest) => {
    const months = monthsByReq[req.id] ?? req.months_charged ?? 12;
    const isExempt = exemptByReq[req.id] ?? req.is_exempt ?? false;
    const markPaid = !isExempt && Boolean(paidByReq[req.id]);
    setBusyId(req.id);
    setError(null);
    setFeedback(null);
    try {
      await updateRequestStatus(req.id, {
        status: "aprovado",
        months_charged: months,
        is_exempt: isExempt,
      });
      if (markPaid) {
        await markServiceAsPaid(req, months);
      }
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao aprovar.");
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkPaid = async (req: ServiceRequest) => {
    setBusyId(req.id);
    setError(null);
    setFeedback(null);
    try {
      if (req.is_exempt) {
        await updateRequestStatus(req.id, { status: req.status, is_exempt: false });
      }
      await markServiceAsPaid(req);
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao marcar como pago.");
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (id: number) => {
    setBusyId(id);
    setError(null);
    try {
      await updateRequestStatus(id, { status: "recusado" });
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao recusar.");
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleExempt = async (req: ServiceRequest) => {
    setBusyId(req.id);
    setError(null);
    try {
      await updateRequestStatus(req.id, {
        status: req.status,
        is_exempt: !req.is_exempt,
      });
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao atualizar isenção.");
    } finally {
      setBusyId(null);
    }
  };

  const isReqPaid = (r: ServiceRequest) => {
    if (r.status !== "aprovado" || r.is_exempt) return false;
    return isServicePaidInCharge(findUserCharge(r.user_id), r.service_id, r.service_name);
  };

  const approvedCount = requests.filter((r) => r.status === "aprovado").length;
  const paidCount = requests.filter((r) => isReqPaid(r)).length;
  const unpaidApprovedCount = requests.filter(
    (r) => r.status === "aprovado" && !r.is_exempt && !isReqPaid(r),
  ).length;

  const filteredRequests = requests.filter((r) => {
    const q = query.trim().toLowerCase();
    if (q) {
      const match =
        (r.user_name ?? "").toLowerCase().includes(q) ||
        (r.user_email ?? "").toLowerCase().includes(q) ||
        r.service_name.toLowerCase().includes(q);
      if (!match) return false;
    }
    if (statusFilter === "pendentes") return r.status === "solicitado";
    if (statusFilter === "aprovados") return r.status === "aprovado";
    if (statusFilter === "pagos") return isReqPaid(r);
    if (statusFilter === "em_aberto") return r.status === "aprovado" && !r.is_exempt && !isReqPaid(r);
    return true;
  });

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">PARTICIPAÇÃO</p>
          <h1>Solicitações</h1>
          <p className="muted">
            Aprove ou recuse pedidos, marque isenção (R$ 0) ou dê baixa como pago diretamente aqui.
          </p>
        </div>
        <span className="info-chip">
          <Users size={15} /> {pending} aguardando análise
        </span>
      </div>
      <div className="toolbar">
        <div className="search">
          <Search size={17} />
          <input
            placeholder="Buscar por nome, e-mail ou serviço..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Buscar solicitação"
          />
        </div>
        <div className="filter-pills">
          <button
            className={`filter-btn ${statusFilter === "all" ? "active-filter" : ""}`}
            onClick={() => setStatusFilter("all")}
          >
            Todos ({requests.length})
          </button>
          <button
            className={`filter-btn ${statusFilter === "pendentes" ? "active-filter" : ""}`}
            onClick={() => setStatusFilter("pendentes")}
          >
            Pendentes ({pending})
          </button>
          <button
            className={`filter-btn ${statusFilter === "aprovados" ? "active-filter" : ""}`}
            onClick={() => setStatusFilter("aprovados")}
          >
            Aprovados ({approvedCount})
          </button>
          <button
            className={`filter-btn ${statusFilter === "pagos" ? "active-filter" : ""}`}
            onClick={() => setStatusFilter("pagos")}
          >
            Pagos ({paidCount})
          </button>
          <button
            className={`filter-btn ${statusFilter === "em_aberto" ? "active-filter" : ""}`}
            onClick={() => setStatusFilter("em_aberto")}
          >
            Em aberto ({unpaidApprovedCount})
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
      <div className="panel table-wrap">
        {loading ? (
          <p className="muted" style={{ textAlign: "center", padding: 40 }}>
            Carregando...
          </p>
        ) : filteredRequests.length === 0 ? (
          <p className="muted" style={{ textAlign: "center", padding: 40 }}>
            {requests.length === 0
              ? "Nenhuma solicitação recebida ainda."
              : "Nenhuma solicitação encontrada para este filtro."}
          </p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Solicitante</th>
                <th>Serviço</th>
                <th>Ciclo / Regra</th>
                <th>Data</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredRequests.map((r) => {
                const months = monthsByReq[r.id] ?? r.months_charged ?? 12;
                const isExempt = exemptByReq[r.id] ?? r.is_exempt ?? false;
                const markPaid = Boolean(paidByReq[r.id]);
                const userCharge = findUserCharge(r.user_id);
                const isAlreadyPaid =
                  !r.is_exempt && isServicePaidInCharge(userCharge, r.service_id, r.service_name);
                const isBusy = busyId === r.id;

                return (
                  <tr key={r.id}>
                    <td>
                      <div className="person">
                        <div className="person-avatar">
                          {(r.user_name ?? "?")
                            .split(" ")
                            .map((n) => n[0])
                            .slice(0, 2)
                            .join("")}
                        </div>
                        <div>
                          <strong>{r.user_name}</strong>
                          <small>{r.user_email}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <b>{r.service_name}</b>
                    </td>
                    <td>
                      {r.status === "solicitado" ? (
                        <div className="inline-rule-controls">
                          <select
                            value={months}
                            onChange={(e) =>
                              setMonthsByReq((prev) => ({ ...prev, [r.id]: Number(e.target.value) }))
                            }
                            aria-label="Meses cobrados"
                          >
                            {[12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((m) => (
                              <option key={m} value={m}>
                                {m === 12 ? "Anuidade (12m)" : `Proporcional (${m}m)`}
                              </option>
                            ))}
                          </select>
                          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                            <label className="tiny-check">
                              <input
                                type="checkbox"
                                checked={isExempt}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setExemptByReq((prev) => ({ ...prev, [r.id]: checked }));
                                  if (checked) setPaidByReq((prev) => ({ ...prev, [r.id]: false }));
                                }}
                              />
                              <span>Isento (R$ 0)</span>
                            </label>
                            <label className="tiny-check">
                              <input
                                type="checkbox"
                                checked={markPaid}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setPaidByReq((prev) => ({ ...prev, [r.id]: checked }));
                                  if (checked) setExemptByReq((prev) => ({ ...prev, [r.id]: false }));
                                }}
                              />
                              <span>Já pago</span>
                            </label>
                          </div>
                        </div>
                      ) : (
                        <span className="muted">
                          {r.is_exempt
                            ? "Isento (R$ 0)"
                            : r.months_charged < 12
                              ? `Proporcional (${r.months_charged}/12 meses)`
                              : "Anuidade cheia (12 meses)"}
                        </span>
                      )}
                    </td>
                    <td>{new Date(r.created_at).toLocaleDateString("pt-BR")}</td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                        <StatusPill status={r.status} />
                        {r.status === "aprovado" && !r.is_exempt && isAlreadyPaid && (
                          <StatusPill status="pago" />
                        )}
                      </div>
                    </td>
                    <td>
                      {r.status === "solicitado" ? (
                        <div className="row-actions">
                          <button className="approve" onClick={() => handleApprove(r)} disabled={isBusy}>
                            <Check size={14} /> {isBusy ? "..." : "Aprovar"}
                          </button>
                          <button className="reject" onClick={() => handleReject(r.id)} disabled={isBusy}>
                            <X size={14} /> Recusar
                          </button>
                        </div>
                      ) : r.status === "aprovado" ? (
                        <div className="row-actions" style={{ flexWrap: "wrap" }}>
                          {!r.is_exempt && !isAlreadyPaid && (
                            <button
                              className="approve"
                              onClick={() => handleMarkPaid(r)}
                              disabled={isBusy}
                              title="Gerar/quitar cobrança e marcar como Pago"
                            >
                              <CircleDollarSign size={13} /> {isBusy ? "..." : "Marcar pago"}
                            </button>
                          )}
                          <button
                            className="secondary-btn tiny-btn"
                            onClick={() => handleToggleExempt(r)}
                            disabled={isBusy}
                            title="Alternar isenção R$ 0"
                          >
                            <Gift size={13} /> {r.is_exempt ? "Remover isenção" : "Marcar isento"}
                          </button>
                          <button className="reject" onClick={() => handleReject(r.id)} disabled={isBusy}>
                            <X size={13} /> Remover
                          </button>
                        </div>
                      ) : (
                        <span className="muted">Recusado</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
