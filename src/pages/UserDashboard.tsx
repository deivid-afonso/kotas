import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  CircleDollarSign,
  Clock,
  QrCode,
  WalletCards,
  X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { listServices } from "../api/services";
import { cancelRequest, listMyRequests, type ServiceRequest } from "../api/requests";
import { listMyCharges } from "../api/charges";
import { ApiError } from "../api/client";
import type { AnnualCharge, Service } from "../types";
import {
  brl,
  brlFromCents,
  calcProportionalCents,
  formatDate,
  formatServiceDisplayName,
  getRemainingCents,
  isServicePaidInCharge,
  toCents,
} from "../utils";
import { Metric } from "../components/Metric";
import { StatusPill } from "../components/StatusPill";

type DetailModalKind = "active" | "total" | "pending" | null;

export default function UserDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [services, setServices] = useState<Service[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [charges, setCharges] = useState<AnnualCharge[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeModal, setActiveModal] = useState<DetailModalKind>(null);
  const [cancelingId, setCancelingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    if (!activeModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActiveModal(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeModal]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listServices(), listMyRequests(), listMyCharges()])
      .then(([svcs, reqs, ch]) => {
        if (cancelled) return;
        setServices(svcs);
        setRequests(reqs);
        setCharges(ch);
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Erro ao carregar seu painel.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const serviceById = new Map(services.map((s) => [s.id, s]));
  const approved = requests.filter((r) => r.status === "aprovado");
  const pending = requests.filter((r) => r.status === "solicitado");

  const myServices = approved
    .map((r) => ({ req: r, svc: serviceById.get(r.service_id) }))
    .filter((pair): pair is { req: ServiceRequest; svc: Service } => Boolean(pair.svc));

  const pendingServices = pending
    .map((r) => ({ req: r, svc: serviceById.get(r.service_id) }))
    .filter((pair): pair is { req: ServiceRequest; svc: Service } => Boolean(pair.svc));

  const getReqCents = (req: ServiceRequest, svc: Service) => {
    if (req.is_exempt) return 0;
    return calcProportionalCents(
      req.custom_charge_cents ?? toCents(svc.chargeValue),
      req.months_charged || 12,
    );
  };

  const totalAnnualCents = myServices.reduce((sum, { req, svc }) => sum + getReqCents(req, svc), 0);
  const pendingTotalCents = pendingServices.reduce((sum, { svc }) => sum + toCents(svc.chargeValue), 0);

  const openCharge = charges.find(
    (c) =>
      c.status === "pendente" ||
      c.status === "parcial" ||
      c.status === "vencido" ||
      c.status === "aguardando_confirmacao",
  );
  const latestCharge = charges[0] ?? null;

  // Marca cada serviço com seu status individual (Pago vs Pendente) mesmo em cobranças parciais
  const getServicePaymentStatus = (serviceId: number, isExempt: boolean): string => {
    if (isExempt) return "isento";
    const svcName = serviceById.get(serviceId)?.name;
    for (const c of charges) {
      if (c.items.some((it) => it.service_id === serviceId)) {
        if (isServicePaidInCharge(c, serviceId, svcName)) return "pago";
        if (c.status === "parcial") return "pendente";
        return c.status;
      }
    }
    return "a_cobrar";
  };

  const handleCancelPending = async (reqId: number) => {
    setCancelingId(reqId);
    setError(null);
    try {
      await cancelRequest(reqId);
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não foi possível cancelar a solicitação.");
    } finally {
      setCancelingId(null);
    }
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">MEU PAINEL</p>
          <h1>
            Olá, {user?.name.split(" ")[0]} <span>👋</span>
          </h1>
          <p className="muted">
            Toque em qualquer card abaixo para ver o detalhamento e o status de pagamento.
          </p>
        </div>
        {openCharge ? (
          <button className="primary-btn" onClick={() => navigate("/charges")}>
            <QrCode size={16} /> Pagar PIX ({brlFromCents(getRemainingCents(openCharge))})
          </button>
        ) : (
          <button className="primary-btn" onClick={() => navigate("/services")}>
            Explorar grupos
          </button>
        )}
      </div>

      {error && (
        <div className="login-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      <section className="metric-grid" aria-label="Resumo pessoal">
        <Metric
          label="Serviços ativos"
          value={String(myServices.length)}
          detail={
            myServices.length > 0
              ? `${myServices.map((x) => x.svc.name).join(", ")} · ver status`
              : "Nenhum ainda"
          }
          tone="blue"
          icon={CircleDollarSign}
          onClick={() => setActiveModal("active")}
        />
        <Metric
          label="Total da anuidade"
          value={brlFromCents(totalAnnualCents)}
          detail={
            totalAnnualCents > 0
              ? `≈ ${brl(totalAnnualCents / 100 / 12)}/mês · ver detalhes`
              : "Ver detalhamento"
          }
          tone="green"
          icon={Check}
          onClick={() => setActiveModal("total")}
        />
        <Metric
          label="Aguardando aprovação"
          value={
            pendingServices.length > 0
              ? `${pendingServices.length} · ${brlFromCents(pendingTotalCents)}`
              : "0"
          }
          detail={
            pendingServices.length > 0
              ? `${pendingServices.map((x) => x.svc.name).join(", ")} · ver lista`
              : "Nenhum pedido pendente"
          }
          tone={pendingServices.length > 0 ? "yellow" : "green"}
          icon={WalletCards}
          onClick={() => setActiveModal("pending")}
        />
        <Metric
          label="Cobranças em aberto"
          value={openCharge ? brlFromCents(getRemainingCents(openCharge)) : "R$ 0,00"}
          detail={
            openCharge
              ? openCharge.status === "aguardando_confirmacao"
                ? "Comprovante em análise · abrir PIX"
                : `Vence em ${formatDate(openCharge.due_date)} · pagar PIX`
              : latestCharge?.status === "pago"
                ? "Anuidade paga · ver comprovante"
                : "Ver cobranças PIX"
          }
          tone={openCharge && openCharge.status !== "aguardando_confirmacao" ? "red" : "green"}
          icon={CalendarDays}
          onClick={() => navigate("/charges")}
        />
      </section>

      <div className="content-grid">
        <section className="panel" style={{ padding: "21px 22px" }}>
          <div className="panel-header">
            <div>
              <h2>Meus serviços</h2>
              <p>Assinaturas aprovadas e status de pagamento</p>
            </div>
            <button className="link-btn" onClick={() => navigate("/services")}>
              Ver catálogo
            </button>
          </div>
          <div style={{ marginTop: 16 }}>
            {myServices.map(({ req, svc }) => {
              const amountCents = getReqCents(req, svc);
              const payStatus = getServicePaymentStatus(svc.id, req.is_exempt);
              return (
                <div className="renewal" key={svc.id}>
                  <div className="service-logo" style={{ background: svc.color }}>
                    {svc.name[0]}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <strong>{formatServiceDisplayName(svc, services)}</strong>
                    <small>
                      {svc.plan}
                      {req.is_exempt
                        ? " · Isento"
                        : req.months_charged < 12
                          ? ` · ${req.months_charged} meses`
                          : ""}
                    </small>
                    <div style={{ marginTop: 5 }}>
                      {payStatus === "a_cobrar" ? (
                        <span className="status-pill pendente">Aguardando geração do PIX</span>
                      ) : (
                        <StatusPill status={payStatus} />
                      )}
                    </div>
                  </div>
                  <div className="renewal-date">
                    <strong>{brlFromCents(amountCents)}</strong>
                    <small>Renova {formatDate(svc.renewsAt)}</small>
                  </div>
                </div>
              );
            })}
            {myServices.length === 0 && !loading && (
              <div style={{ textAlign: "center", padding: 40 }}>
                <p className="muted">Você ainda não participa de nenhum serviço.</p>
                <button
                  className="primary-btn"
                  style={{ marginTop: 16 }}
                  onClick={() => navigate("/services")}
                >
                  Explorar serviços disponíveis
                </button>
              </div>
            )}
          </div>
        </section>

        <section className="panel alerts-panel">
          <div className="panel-header">
            <div>
              <h2>Minhas solicitações</h2>
              <p>Histórico de pedidos</p>
            </div>
          </div>
          {requests.length === 0 ? (
            <p className="muted" style={{ textAlign: "center", padding: 40 }}>
              {loading ? "Carregando..." : "Nenhuma solicitação enviada."}
            </p>
          ) : (
            requests.map((r) => {
              const svc = serviceById.get(r.service_id);
              return (
                <div className="alert-item" key={r.id}>
                  <div
                    className={`alert-symbol ${r.status === "aprovado" ? "blue" : r.status === "recusado" ? "red" : "yellow"}`}
                  >
                    {r.status === "aprovado" ? (
                      <Check size={16} />
                    ) : r.status === "recusado" ? (
                      <X size={16} />
                    ) : (
                      <Clock size={16} />
                    )}
                  </div>
                  <div style={{ flex: 1 }}>
                    <strong>{r.service_name}</strong>
                    <p>
                      {r.status === "aprovado"
                        ? "Aprovado"
                        : r.status === "recusado"
                          ? "Recusado"
                          : "Aguardando aprovação"}
                      {svc ? ` · ${brl(svc.chargeValue)}/ano` : ""}
                      {" · "}
                      {new Date(r.created_at).toLocaleDateString("pt-BR")}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </section>
      </div>

      {/* Modal 1: Serviços ativos + Status de pagamento */}
      {activeModal === "active" && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Status dos meus serviços ativos"
          onClick={() => setActiveModal(null)}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <p className="eyebrow">STATUS DE PAGAMENTO</p>
                <h2>Serviços ativos ({myServices.length})</h2>
              </div>
              <button className="close-btn" onClick={() => setActiveModal(null)} aria-label="Fechar">
                <X />
              </button>
            </div>

            {latestCharge && (
              <div
                className={latestCharge.status === "pago" ? "success-banner" : "warning-note"}
                style={{ marginBottom: 14 }}
              >
                {latestCharge.status === "pago" ? <Check size={15} /> : <Clock size={15} />}
                <span>
                  {latestCharge.status === "pago"
                    ? `Anuidade ${latestCharge.reference_year} paga (${brlFromCents(latestCharge.total_cents)})!`
                    : latestCharge.status === "aguardando_confirmacao"
                      ? `Comprovante enviado (${brlFromCents(latestCharge.total_cents)}) · aguardando confirmação do admin.`
                      : `Cobrança ${latestCharge.reference_year} em aberto: ${brlFromCents(latestCharge.total_cents)} (vence em ${formatDate(latestCharge.due_date)}).`}
                </span>
              </div>
            )}

            {myServices.length === 0 ? (
              <p className="muted" style={{ textAlign: "center", padding: 24 }}>
                Você ainda não tem serviços aprovados.
              </p>
            ) : (
              <div className="charge-items-list">
                {myServices.map(({ req, svc }) => {
                  const payStatus = getServicePaymentStatus(svc.id, req.is_exempt);
                  const amountCents = getReqCents(req, svc);
                  return (
                    <div className="charge-item-row" key={svc.id}>
                      <div className="person">
                        <div className="mini-logo" style={{ background: svc.color }}>
                          {svc.name[0]}
                        </div>
                        <div>
                          <strong>{svc.name}</strong>
                          <small>
                            {svc.plan} · Renova {formatDate(svc.renewsAt)}
                          </small>
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <b style={{ display: "block", marginBottom: 4 }}>{brlFromCents(amountCents)}</b>
                        {payStatus === "a_cobrar" ? (
                          <span className="status-pill pendente">Aguardando PIX</span>
                        ) : (
                          <StatusPill status={payStatus} />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="modal-footer">
              <button className="secondary-btn" onClick={() => setActiveModal(null)}>
                Fechar
              </button>
              <button
                className="primary-btn"
                onClick={() => {
                  setActiveModal(null);
                  navigate("/charges");
                }}
              >
                Ver cobranças PIX <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Detalhamento do Total da Anuidade */}
      {activeModal === "total" && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Detalhamento da anuidade"
          onClick={() => setActiveModal(null)}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <p className="eyebrow">RESUMO FINANCEIRO</p>
                <h2>Detalhamento da anuidade</h2>
              </div>
              <button className="close-btn" onClick={() => setActiveModal(null)} aria-label="Fechar">
                <X />
              </button>
            </div>

            {myServices.length > 0 && (
              <>
                <p className="detail-section-title">Serviços aprovados</p>
                <div className="charge-items-list" style={{ marginBottom: 14 }}>
                  {myServices.map(({ req, svc }) => {
                    const cents = getReqCents(req, svc);
                    return (
                      <div className="charge-item-row" key={svc.id}>
                        <div className="person">
                          <div className="mini-logo" style={{ background: svc.color }}>
                            {svc.name[0]}
                          </div>
                          <div>
                            <strong>{svc.name}</strong>
                            <small>
                              {req.is_exempt
                                ? "Isento (R$ 0)"
                                : req.months_charged < 12
                                  ? `Proporcional (${req.months_charged}/12 meses)`
                                  : `Anuidade · ≈ ${brl(cents / 100 / 12)}/mês`}
                            </small>
                          </div>
                        </div>
                        <b>{brlFromCents(cents)}</b>
                      </div>
                    );
                  })}
                  <div className="charge-item-row detail-total-row">
                    <strong>Subtotal aprovado</strong>
                    <strong className="positive">{brlFromCents(totalAnnualCents)}</strong>
                  </div>
                </div>
              </>
            )}

            {pendingServices.length > 0 && (
              <>
                <p className="detail-section-title">Aguardando aprovação</p>
                <div className="charge-items-list" style={{ marginBottom: 14 }}>
                  {pendingServices.map(({ svc }) => (
                    <div className="charge-item-row" key={svc.id}>
                      <div className="person">
                        <div className="mini-logo" style={{ background: svc.color }}>
                          {svc.name[0]}
                        </div>
                        <div>
                          <strong>{svc.name}</strong>
                          <small>≈ {brl(svc.chargeValue / 12)}/mês · Em análise</small>
                        </div>
                      </div>
                      <b>{brl(svc.chargeValue)}</b>
                    </div>
                  ))}
                  <div className="charge-item-row detail-total-row">
                    <strong>Total geral (se tudo for aprovado)</strong>
                    <strong>{brlFromCents(totalAnnualCents + pendingTotalCents)}</strong>
                  </div>
                </div>
              </>
            )}

            {myServices.length === 0 && pendingServices.length === 0 && (
              <p className="muted" style={{ textAlign: "center", padding: 24 }}>
                Nenhum serviço selecionado ainda.
              </p>
            )}

            <div className="modal-footer">
              <button className="secondary-btn" onClick={() => setActiveModal(null)}>
                Fechar
              </button>
              <button
                className="primary-btn"
                onClick={() => {
                  setActiveModal(null);
                  navigate("/charges");
                }}
              >
                Ir para pagamento PIX <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Serviços aguardando aprovação */}
      {activeModal === "pending" && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Serviços aguardando aprovação"
          onClick={() => setActiveModal(null)}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <p className="eyebrow">SOLICITAÇÕES EM ANÁLISE</p>
                <h2>Aguardando aprovação ({pendingServices.length})</h2>
              </div>
              <button className="close-btn" onClick={() => setActiveModal(null)} aria-label="Fechar">
                <X />
              </button>
            </div>

            {pendingServices.length === 0 ? (
              <p className="muted" style={{ textAlign: "center", padding: 24 }}>
                Nenhuma solicitação aguardando aprovação no momento.
              </p>
            ) : (
              <div className="charge-items-list">
                {pendingServices.map(({ req, svc }) => (
                  <div className="charge-item-row" key={req.id}>
                    <div className="person">
                      <div className="mini-logo" style={{ background: svc.color }}>
                        {svc.name[0]}
                      </div>
                      <div>
                        <strong>{svc.name}</strong>
                        <small>
                          {svc.plan} · Pedido em {new Date(req.created_at).toLocaleDateString("pt-BR")}
                        </small>
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div style={{ textAlign: "right" }}>
                        <b style={{ display: "block" }}>{brl(svc.chargeValue)}</b>
                        <small className="muted">≈ {brl(svc.chargeValue / 12)}/mês</small>
                      </div>
                      <button
                        type="button"
                        className="secondary-btn tiny-btn"
                        disabled={cancelingId === req.id}
                        onClick={() => handleCancelPending(req.id)}
                      >
                        {cancelingId === req.id ? "..." : "Cancelar"}
                      </button>
                    </div>
                  </div>
                ))}
                <div className="charge-item-row detail-total-row">
                  <strong>Total em aprovação</strong>
                  <strong>{brlFromCents(pendingTotalCents)}</strong>
                </div>
              </div>
            )}

            <div className="modal-footer">
              <button className="secondary-btn" onClick={() => setActiveModal(null)}>
                Fechar
              </button>
              <button
                className="primary-btn"
                onClick={() => {
                  setActiveModal(null);
                  navigate("/services");
                }}
              >
                Adicionar mais serviços <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
