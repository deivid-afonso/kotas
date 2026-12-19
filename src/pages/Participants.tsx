import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, Search, UserPlus, Users } from "lucide-react";
import { listUsers, type RegisteredUser } from "../api/users";
import { listAllRequests, type ServiceRequest } from "../api/requests";
import { listServices } from "../api/services";
import { listAllCharges } from "../api/charges";
import { getAppSettings } from "../api/settings";
import { ApiError } from "../api/client";
import { DEFAULT_SETTINGS } from "../data";
import type { AnnualCharge, AppSettings, Service } from "../types";
import {
  brlFromCents,
  buildChargePixTxid,
  calcProportionalCents,
  formatServiceDisplayName,
  getPaidCents,
  getRemainingCents,
  isServicePaidInCharge,
  toCents,
} from "../utils";
import { StatusPill } from "../components/StatusPill";
import { ParticipantDetailModal } from "../components/ParticipantDetailModal";
import { PaymentModal } from "../components/PaymentModal";
import { PixQrModal } from "../components/PixQrModal";
import { AddManualParticipantModal } from "../components/AddManualParticipantModal";

export default function Participants() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "pending">("all");
  const [users, setUsers] = useState<RegisteredUser[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [charges, setCharges] = useState<AnnualCharge[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [refYear, setRefYear] = useState(() => new Date().getFullYear());
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [paymentModalChargeId, setPaymentModalChargeId] = useState<number | null>(null);
  const [pixModalChargeId, setPixModalChargeId] = useState<number | null>(null);
  const [showAddManual, setShowAddManual] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listUsers(), listServices(), listAllRequests(), listAllCharges(), getAppSettings()])
      .then(([u, s, r, c, appSettings]) => {
        if (cancelled) return;
        setUsers(u);
        setServices(s);
        setRequests(r);
        setCharges(c);
        setSettings(appSettings);
        setRefYear(appSettings.reference_year || new Date().getFullYear());
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Erro ao carregar participantes.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const serviceById = useMemo(() => new Map(services.map((s) => [s.id, s])), [services]);

  const filtered = users.filter((u) => {
    const match =
      u.name.toLowerCase().includes(query.toLowerCase()) ||
      u.email.toLowerCase().includes(query.toLowerCase());
    if (!match) return false;
    const hasApproved = requests.some((r) => r.user_id === u.id && r.status === "aprovado");
    if (filter === "active") return hasApproved;
    if (filter === "pending") return !hasApproved;
    return true;
  });

  const selectedUser = selectedUserId ? users.find((u) => u.id === selectedUserId) ?? null : null;
  const paymentModalCharge = paymentModalChargeId
    ? charges.find((c) => c.id === paymentModalChargeId) ?? null
    : null;
  const pixModalCharge = pixModalChargeId
    ? charges.find((c) => c.id === pixModalChargeId) ?? null
    : null;

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">GESTÃO</p>
          <h1>Participantes</h1>
          <p className="muted">
            Clique em qualquer participante para conferir serviços ativos, pagos, pendentes e histórico.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <span className="info-chip">
            <Users size={15} /> {users.length} cadastrado{users.length !== 1 ? "s" : ""}
          </span>
          <button className="primary-btn" onClick={() => setShowAddManual(true)}>
            <UserPlus size={16} /> Adicionar participante
          </button>
        </div>
      </div>
      <div className="toolbar">
        <div className="search">
          <Search size={17} />
          <input
            placeholder="Buscar por nome ou e-mail..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Buscar participante"
          />
        </div>
        <div className="filter-pills">
          <button
            className={`filter-btn ${filter === "all" ? "active-filter" : ""}`}
            onClick={() => setFilter("all")}
          >
            Todos
          </button>
          <button
            className={`filter-btn ${filter === "active" ? "active-filter" : ""}`}
            onClick={() => setFilter("active")}
          >
            Com grupos ativos
          </button>
          <button
            className={`filter-btn ${filter === "pending" ? "active-filter" : ""}`}
            onClick={() => setFilter("pending")}
          >
            Sem grupos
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
        ) : filtered.length === 0 ? (
          <p className="muted" style={{ textAlign: "center", padding: 40 }}>
            {users.length === 0 ? "Nenhum participante cadastrado ainda." : "Nenhum resultado encontrado."}
          </p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Participante</th>
                <th>Contato</th>
                <th>Serviços</th>
                <th>Anuidade estimada</th>
                <th>Pagamento</th>
                <th aria-label="Abrir detalhes" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => {
                const userReqs = requests.filter((r) => r.user_id === u.id);
                const approved = userReqs.filter((r) => r.status === "aprovado");
                const annualCents = approved.reduce((sum, r) => {
                  const svc = serviceById.get(r.service_id);
                  if (!svc || r.is_exempt) return sum;
                  return (
                    sum +
                    calcProportionalCents(r.custom_charge_cents ?? toCents(svc.chargeValue), r.months_charged || 12)
                  );
                }, 0);
                const latestCharge =
                  charges.find((c) => c.user_id === u.id && c.reference_year === refYear) ??
                  charges.find((c) => c.user_id === u.id);
                const paidCents = latestCharge ? getPaidCents(latestCharge) : 0;
                const remainingCents = latestCharge ? getRemainingCents(latestCharge) : 0;

                return (
                  <tr
                    key={u.id}
                    tabIndex={0}
                    onClick={() => setSelectedUserId(u.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedUserId(u.id);
                      }
                    }}
                    style={{ cursor: "pointer" }}
                    title={`Clique para ver serviços ativos, pagos e pendentes de ${u.name}`}
                  >
                    <td>
                      <div className="person">
                        <div className="person-avatar">
                          {u.name
                            .split(" ")
                            .map((n) => n[0])
                            .slice(0, 2)
                            .join("")}
                        </div>
                        <div>
                          <strong>
                            {u.name} {u.role === "admin" && <small className="margin-badge">Admin</small>}
                            {u.is_registered === false && <small className="margin-badge">Manual</small>}
                          </strong>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="contact">
                        {u.email || (u.is_registered === false ? "Sem e-mail (pré-plataforma)" : "—")}
                        {u.phone ? ` · ${u.phone}` : ""}
                      </span>
                    </td>
                    <td>
                      {userReqs.length === 0 ? (
                        <span className="muted">Nenhum</span>
                      ) : (
                        <div className="service-tags">
                          {userReqs.map((r) => {
                            const svc = serviceById.get(r.service_id);
                            const isPaid =
                              r.status === "aprovado" &&
                              !r.is_exempt &&
                              isServicePaidInCharge(latestCharge, r.service_id, r.service_name);
                            return (
                              <span key={r.id} style={{ borderColor: svc?.color ?? "#999" }}>
                                {svc ? formatServiceDisplayName(svc, services) : r.service_name}
                                {r.is_exempt ? " (Isento)" : ""}
                                {isPaid ? " · Pago" : ""}
                                {r.status === "solicitado" && " ⏳"}
                                {r.status === "aprovado" && !isPaid && !r.is_exempt && " ✓"}
                                {r.status === "recusado" && " ✗"}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td>
                      <b>{brlFromCents(latestCharge ? latestCharge.total_cents : annualCents)}</b>
                    </td>
                    <td>
                      {latestCharge ? (
                        <div>
                          <StatusPill status={latestCharge.status} />
                          {latestCharge.status === "parcial" && (
                            <small className="muted" style={{ display: "block", marginTop: 3 }}>
                              Pago {brlFromCents(paidCents)} · Falta{" "}
                              <b className="negative">{brlFromCents(remainingCents)}</b>
                            </small>
                          )}
                        </div>
                      ) : (
                        <span className={`tag-status ${approved.length > 0 ? "ativo" : "pendente"}`}>
                          {approved.length > 0 ? "A cobrar" : "Sem cota"}
                        </span>
                      )}
                    </td>
                    <td style={{ textAlign: "right", width: 32 }}>
                      <ChevronRight size={16} className="muted" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {selectedUser && (
        <ParticipantDetailModal
          user={selectedUser}
          requests={requests.filter((r) => r.user_id === selectedUser.id)}
          services={services}
          charges={charges.filter((c) => c.user_id === selectedUser.id)}
          settings={settings}
          refYear={refYear}
          onClose={() => setSelectedUserId(null)}
          onUpdated={reload}
          onOpenPaymentModal={(charge) => {
            setSelectedUserId(null);
            setPaymentModalChargeId(charge.id);
          }}
          onOpenPixModal={(charge) => {
            setSelectedUserId(null);
            setPixModalChargeId(charge.id);
          }}
        />
      )}

      {paymentModalCharge && (
        <PaymentModal
          charge={paymentModalCharge}
          onClose={() => setPaymentModalChargeId(null)}
          onUpdated={reload}
        />
      )}

      {pixModalCharge && (
        <PixQrModal
          title={`PIX de ${pixModalCharge.participant_name}`}
          subtitle={
            getPaidCents(pixModalCharge) > 0
              ? `Saldo restante da Anuidade ${pixModalCharge.reference_year} (já pago ${brlFromCents(getPaidCents(pixModalCharge))})`
              : `Anuidade ${pixModalCharge.reference_year} · ${pixModalCharge.items.map((i) => i.service_name).join(", ")}`
          }
          amount={getRemainingCents(pixModalCharge) / 100}
          txid={buildChargePixTxid(pixModalCharge)}
          description={`Anuidade ${pixModalCharge.reference_year}`}
          settings={settings}
          onClose={() => setPixModalChargeId(null)}
        />
      )}
      {showAddManual && (
        <AddManualParticipantModal
          services={services}
          refYear={refYear}
          onClose={() => setShowAddManual(false)}
          onSaved={(msg) => {
            setFeedback(msg);
            reload();
          }}
        />
      )}
    </>
  );
}
