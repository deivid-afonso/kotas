import { useCallback, useEffect, useState } from "react";
import { Check, Gift, Users, X } from "lucide-react";
import { StatusPill } from "../components/StatusPill";
import { listAllRequests, updateRequestStatus, type ServiceRequest } from "../api/requests";
import { ApiError } from "../api/client";

export default function Requests() {
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [monthsByReq, setMonthsByReq] = useState<Record<number, number>>({});
  const [exemptByReq, setExemptByReq] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    listAllRequests()
      .then((rows) => {
        if (cancelled) return;
        setRequests(rows);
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

  const handleApprove = async (req: ServiceRequest) => {
    const months = monthsByReq[req.id] ?? req.months_charged ?? 12;
    const isExempt = exemptByReq[req.id] ?? req.is_exempt ?? false;
    try {
      await updateRequestStatus(req.id, {
        status: "aprovado",
        months_charged: months,
        is_exempt: isExempt,
      });
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao aprovar.");
    }
  };

  const handleReject = async (id: number) => {
    try {
      await updateRequestStatus(id, { status: "recusado" });
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao recusar.");
    }
  };

  const handleToggleExempt = async (req: ServiceRequest) => {
    try {
      await updateRequestStatus(req.id, {
        status: req.status,
        is_exempt: !req.is_exempt,
      });
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao atualizar isenção.");
    }
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">PARTICIPAÇÃO</p>
          <h1>Solicitações</h1>
          <p className="muted">
            Aprove ou recuse pedidos. Você pode definir meses proporcionais ou isenção (R$ 0) como na planilha.
          </p>
        </div>
        <span className="info-chip">
          <Users size={15} /> {pending} aguardando análise
        </span>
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
        ) : requests.length === 0 ? (
          <p className="muted" style={{ textAlign: "center", padding: 40 }}>
            Nenhuma solicitação recebida ainda.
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
              {requests.map((r) => {
                const months = monthsByReq[r.id] ?? r.months_charged ?? 12;
                const isExempt = exemptByReq[r.id] ?? r.is_exempt ?? false;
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
                          <label className="tiny-check">
                            <input
                              type="checkbox"
                              checked={isExempt}
                              onChange={(e) =>
                                setExemptByReq((prev) => ({ ...prev, [r.id]: e.target.checked }))
                              }
                            />
                            <span>Isento (R$ 0)</span>
                          </label>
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
                      <StatusPill status={r.status} />
                    </td>
                    <td>
                      {r.status === "solicitado" ? (
                        <div className="row-actions">
                          <button className="approve" onClick={() => handleApprove(r)}>
                            <Check size={14} /> Aprovar
                          </button>
                          <button className="reject" onClick={() => handleReject(r.id)}>
                            <X size={14} /> Recusar
                          </button>
                        </div>
                      ) : r.status === "aprovado" ? (
                        <div className="row-actions">
                          <button
                            className="secondary-btn tiny-btn"
                            onClick={() => handleToggleExempt(r)}
                            title="Alternar isenção R$ 0"
                          >
                            <Gift size={13} /> {r.is_exempt ? "Remover isenção" : "Marcar isento"}
                          </button>
                          <button className="reject" onClick={() => handleReject(r.id)}>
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
