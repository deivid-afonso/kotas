import { CalendarDays, Check, CircleDollarSign, Clock, QrCode, WalletCards, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { listServices } from "../api/services";
import { listMyRequests, type ServiceRequest } from "../api/requests";
import { listMyCharges } from "../api/charges";
import type { AnnualCharge, Service } from "../types";
import { brl, brlFromCents, calcProportionalCents, formatDate, toCents } from "../utils";
import { Metric } from "../components/Metric";

export default function UserDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [services, setServices] = useState<Service[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [charges, setCharges] = useState<AnnualCharge[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([listServices(), listMyRequests(), listMyCharges()])
      .then(([svcs, reqs, ch]) => {
        setServices(svcs);
        setRequests(reqs);
        setCharges(ch);
      })
      .catch(() => {
        /* ok */
      })
      .finally(() => setLoading(false));
  }, []);

  const serviceById = new Map(services.map((s) => [s.id, s]));
  const approved = requests.filter((r) => r.status === "aprovado");
  const pending = requests.filter((r) => r.status === "solicitado");
  const myServices = approved
    .map((r) => ({ req: r, svc: serviceById.get(r.service_id) }))
    .filter((pair): pair is { req: ServiceRequest; svc: Service } => Boolean(pair.svc));

  const totalAnnualCents = myServices.reduce((sum, { req, svc }) => {
    if (req.is_exempt) return sum;
    return sum + calcProportionalCents(req.custom_charge_cents ?? toCents(svc.chargeValue), req.months_charged || 12);
  }, 0);

  const openCharge = charges.find((c) => c.status === "pendente" || c.status === "vencido");

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">MEU PAINEL</p>
          <h1>
            Olá, {user?.name.split(" ")[0]} <span>👋</span>
          </h1>
          <p className="muted">Resumo das suas assinaturas anuais compartilhadas.</p>
        </div>
        {openCharge ? (
          <button className="primary-btn" onClick={() => navigate("/charges")}>
            <QrCode size={16} /> Pagar PIX ({brlFromCents(openCharge.total_cents)})
          </button>
        ) : (
          <button className="primary-btn" onClick={() => navigate("/services")}>
            Explorar grupos
          </button>
        )}
      </div>

      <section className="metric-grid" aria-label="Resumo pessoal">
        <Metric
          label="Serviços ativos"
          value={String(myServices.length)}
          detail={myServices.length > 0 ? myServices.map((x) => x.svc.name).join(", ") : "Nenhum ainda"}
          tone="blue"
          icon={CircleDollarSign}
        />
        <Metric
          label="Total da anuidade"
          value={brlFromCents(totalAnnualCents)}
          detail={totalAnnualCents > 0 ? `≈ ${brl(totalAnnualCents / 100 / 12)}/mês` : "Sem valores"}
          tone="green"
          icon={Check}
        />
        <Metric
          label="Aguardando aprovação"
          value={String(pending.length)}
          detail={pending.length > 0 ? "Em análise pelo admin" : "Nenhum pedido pendente"}
          tone={pending.length > 0 ? "yellow" : "green"}
          icon={WalletCards}
        />
        <Metric
          label="Cobranças em aberto"
          value={openCharge ? brlFromCents(openCharge.total_cents) : "R$ 0,00"}
          detail={openCharge ? `Vence em ${formatDate(openCharge.due_date)}` : "Tudo em dia"}
          tone={openCharge ? "red" : "green"}
          icon={CalendarDays}
        />
      </section>

      <div className="content-grid">
        <section className="panel" style={{ padding: "21px 22px" }}>
          <div className="panel-header">
            <div>
              <h2>Meus serviços</h2>
              <p>Assinaturas aprovadas em que você participa</p>
            </div>
            <button className="link-btn" onClick={() => navigate("/services")}>
              Ver catálogo
            </button>
          </div>
          <div style={{ marginTop: 16 }}>
            {myServices.map(({ req, svc }) => {
              const amountCents = req.is_exempt
                ? 0
                : calcProportionalCents(req.custom_charge_cents ?? toCents(svc.chargeValue), req.months_charged || 12);
              return (
                <div className="renewal" key={svc.id}>
                  <div className="service-logo" style={{ background: svc.color }}>
                    {svc.name[0]}
                  </div>
                  <div>
                    <strong>{svc.name}</strong>
                    <small>
                      {svc.plan}
                      {req.is_exempt ? " · Isento" : req.months_charged < 12 ? ` · ${req.months_charged} meses` : ""}
                    </small>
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
                <button className="primary-btn" style={{ marginTop: 16 }} onClick={() => navigate("/services")}>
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
            requests.map((r) => (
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
                <div>
                  <strong>{r.service_name}</strong>
                  <p>
                    {r.status === "aprovado"
                      ? "Aprovado"
                      : r.status === "recusado"
                        ? "Recusado"
                        : "Aguardando aprovação"}
                    {" · "}
                    {new Date(r.created_at).toLocaleDateString("pt-BR")}
                  </p>
                </div>
              </div>
            ))
          )}
        </section>
      </div>
    </>
  );
}
