import { useEffect, useState } from "react";
import { Search, Users } from "lucide-react";
import { listUsers, type RegisteredUser } from "../api/users";
import { listAllRequests, type ServiceRequest } from "../api/requests";
import { listServices } from "../api/services";
import { listAllCharges } from "../api/charges";
import { ApiError } from "../api/client";
import type { AnnualCharge, Service } from "../types";
import { brlFromCents, calcProportionalCents, toCents } from "../utils";
import { StatusPill } from "../components/StatusPill";

export default function Participants() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "pending">("all");
  const [users, setUsers] = useState<RegisteredUser[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [charges, setCharges] = useState<AnnualCharge[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([listUsers(), listServices(), listAllRequests(), listAllCharges()])
      .then(([u, s, r, c]) => {
        setUsers(u);
        setServices(s);
        setRequests(r);
        setCharges(c);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Erro ao carregar participantes."))
      .finally(() => setLoading(false));
  }, []);

  const serviceById = new Map(services.map((s) => [s.id, s]));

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

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">GESTÃO</p>
          <h1>Participantes</h1>
          <p className="muted">Amigos cadastrados, grupos ativos e situação da anuidade PIX.</p>
        </div>
        <span className="info-chip">
          <Users size={15} /> {users.length} cadastrado{users.length !== 1 ? "s" : ""}
        </span>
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
                const latestCharge = charges.find((c) => c.user_id === u.id);

                return (
                  <tr key={u.id}>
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
                          </strong>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="contact">
                        {u.email}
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
                            return (
                              <span key={r.id} style={{ borderColor: svc?.color ?? "#999" }}>
                                {r.service_name}
                                {r.is_exempt ? " (Isento)" : ""}
                                {r.status === "solicitado" && " ⏳"}
                                {r.status === "aprovado" && " ✓"}
                                {r.status === "recusado" && " ✗"}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td>
                      <b>{brlFromCents(annualCents)}</b>
                    </td>
                    <td>
                      {latestCharge ? (
                        <StatusPill status={latestCharge.status} />
                      ) : (
                        <span className={`tag-status ${approved.length > 0 ? "ativo" : "pendente"}`}>
                          {approved.length > 0 ? "A cobrar" : "Sem cota"}
                        </span>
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
