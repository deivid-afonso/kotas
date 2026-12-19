import { useEffect, useState } from "react";
import {
  AlertCircle,
  Bell,
  CalendarDays,
  Check,
  ChevronRight,
  CircleDollarSign,
  Plus,
  WalletCards,
  Zap,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { listServices } from "../api/services";
import { listAllRequests } from "../api/requests";
import { listAllCharges } from "../api/charges";
import { ApiError } from "../api/client";
import type { AnnualCharge, Service } from "../types";
import {
  brl,
  brlFromCents,
  formatDate,
  formatTodayHeader,
  getPaidCents,
  getRemainingCents,
  isChargeOverdue,
} from "../utils";
import { Metric } from "../components/Metric";

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const firstName = user?.name.split(" ")[0] ?? "Admin";
  const [services, setServices] = useState<Service[]>([]);
  const [charges, setCharges] = useState<AnnualCharge[]>([]);
  const [pendingRequests, setPendingRequests] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listServices(), listAllRequests(), listAllCharges()])
      .then(([svcs, reqs, ch]) => {
        if (cancelled) return;
        setServices(svcs);
        setPendingRequests(reqs.filter((r) => r.status === "solicitado").length);
        setCharges(ch);
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Erro ao carregar painel.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeCharges = charges.filter((c) => c.status !== "cancelado" && c.status !== "isento");
  const totalCostAnnual = services.reduce((sum, s) => sum + s.annualValue, 0);
  const activeExpectedRevenue = services.reduce((sum, s) => sum + s.chargeValue * s.participants, 0);
  const totalBilledCents = activeCharges.reduce((sum, c) => sum + c.total_cents, 0);
  const paidCents = activeCharges.reduce((sum, c) => sum + getPaidCents(c), 0);
  const remainingCents = activeCharges.reduce((sum, c) => sum + getRemainingCents(c), 0);
  const pendingConfirmCount = activeCharges.filter((c) => c.status === "aguardando_confirmacao").length;
  const overdueCents = activeCharges
    .filter((c) => isChargeOverdue(c))
    .reduce((sum, c) => sum + getRemainingCents(c), 0);

  const [now] = useState(() => Date.now());
  const sortedByRenewal = [...services].sort(
    (a, b) => new Date(a.renewsAt).getTime() - new Date(b.renewsAt).getTime(),
  );
  const upcomingRenewals = sortedByRenewal.filter((s) => new Date(s.renewsAt).getTime() >= now);
  const nextRenewal = upcomingRenewals[0];
  const nextRenewalDays = nextRenewal
    ? Math.max(0, Math.ceil((new Date(nextRenewal.renewsAt).getTime() - now) / 86400000))
    : 0;

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">{formatTodayHeader()}</p>
          <h1>
            {getGreeting()}, {firstName} <span>👋</span>
          </h1>
          <p className="muted">
            Resumo financeiro das assinaturas anuais compartilhadas via PIX.
          </p>
        </div>
        <button className="primary-btn" onClick={() => navigate("/charges")}>
          <Plus size={17} /> Gerar cobranças PIX
        </button>
      </div>

      {error && (
        <div className="login-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      <section className="metric-grid" aria-label="Indicadores financeiros">
        <Metric
          label="Custo anual dos planos"
          value={brl(totalCostAnnual)}
          detail={`Previsto com ativos: ${brl(activeExpectedRevenue)}`}
          tone="blue"
          icon={CircleDollarSign}
          onClick={() => navigate("/services")}
        />
        <Metric
          label="Recebido via PIX"
          value={brlFromCents(paidCents)}
          detail={
            totalBilledCents > 0
              ? `${Math.round((paidCents / totalBilledCents) * 100)}% do cobrado`
              : "Sem cobranças pagas"
          }
          tone="green"
          icon={Check}
          onClick={() => navigate("/charges")}
        />
        <Metric
          label="Aguardando PIX"
          value={brlFromCents(Math.max(0, remainingCents - overdueCents))}
          detail={
            pendingConfirmCount > 0
              ? `${pendingConfirmCount} comprovante(s) p/ confirmar`
              : "Inclui saldos parciais"
          }
          tone="yellow"
          icon={WalletCards}
          onClick={() => navigate("/charges")}
        />
        <Metric
          label="Em atraso"
          value={brlFromCents(overdueCents)}
          detail={overdueCents > 0 ? "Ação necessária" : "Nenhuma cobrança vencida"}
          tone="red"
          icon={AlertCircle}
          onClick={() => navigate("/charges")}
        />
      </section>

      <div className="content-grid">
        <section className="panel" style={{ padding: "21px 22px" }}>
          <div className="panel-header">
            <div>
              <h2>Participantes por serviço</h2>
              <p>Assinaturas ativas e valor da anuidade por pessoa</p>
            </div>
            <button className="link-btn" onClick={() => navigate("/services")}>
              Gerenciar
            </button>
          </div>
          <div className="occupancy-list">
            {services.map((s) => (
              <div className="occupancy" key={s.id}>
                <div className="occ-title">
                  <span className="mini-logo" style={{ background: s.color }}>
                    {s.name[0]}
                  </span>
                  <strong>{s.name}</strong>
                  <span className="within">{brl(s.chargeValue)}/ano</span>
                  <b>
                    {s.participants} participante{s.participants !== 1 ? "s" : ""}
                  </b>
                </div>
              </div>
            ))}
          </div>
        </section>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <section className="panel alerts-panel">
            <div className="panel-header">
              <div>
                <h2>Alertas e ações rápidas</h2>
                <p>Pendências que precisam da sua atenção</p>
              </div>
            </div>
            {pendingConfirmCount > 0 && (
              <div className="alert-item">
                <div className="alert-symbol blue">
                  <Zap size={16} />
                </div>
                <div>
                  <strong>
                    {pendingConfirmCount} pagamento{pendingConfirmCount > 1 ? "s" : ""} PIX para confirmar
                  </strong>
                  <p>Confira o comprovante e dê baixa em 1 clique</p>
                </div>
                <button onClick={() => navigate("/pix")} aria-label="Ver PIX">
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
            {pendingRequests > 0 && (
              <div className="alert-item">
                <div className="alert-symbol yellow">
                  <Bell size={16} />
                </div>
                <div>
                  <strong>
                    {pendingRequests} solicitação{pendingRequests > 1 ? "ões" : ""} pendente
                    {pendingRequests > 1 ? "s" : ""}
                  </strong>
                  <p>Aprove ou recuse pedidos de entrada nos grupos</p>
                </div>
                <button onClick={() => navigate("/requests")} aria-label="Ver solicitações">
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
            {nextRenewal && (
              <div className="alert-item">
                <div className="alert-symbol red">
                  <CalendarDays size={16} />
                </div>
                <div>
                  <strong>
                    {nextRenewal.name} renova em {nextRenewalDays} dias
                  </strong>
                  <p>Renovação em {formatDate(nextRenewal.renewsAt)}</p>
                </div>
                <button onClick={() => navigate("/services")} aria-label="Ver serviços">
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
            {pendingConfirmCount === 0 && pendingRequests === 0 && !nextRenewal && (
              <p className="muted" style={{ textAlign: "center", padding: 30 }}>
                Tudo em dia! Nenhum alerta no momento.
              </p>
            )}
          </section>

          <section className="panel renewal-panel">
            <div className="panel-header">
              <div>
                <h2>Próximas renovações</h2>
                <p>Ciclo anual individual de cada serviço</p>
              </div>
              <button className="link-btn" onClick={() => navigate("/services")}>
                Ver todas
              </button>
            </div>
            {sortedByRenewal.slice(0, 4).map((s) => {
              const days = Math.max(0, Math.ceil((new Date(s.renewsAt).getTime() - now) / 86400000));
              return (
                <div className="renewal" key={s.id}>
                  <div className="service-logo" style={{ background: s.color }}>
                    {s.name[0]}
                  </div>
                  <div>
                    <strong>{s.name}</strong>
                    <small>{s.plan}</small>
                  </div>
                  <div className="renewal-date">
                    <strong>{formatDate(s.renewsAt)}</strong>
                    <small>em {days} dias</small>
                  </div>
                </div>
              );
            })}
          </section>
        </div>
      </div>
    </>
  );
}
