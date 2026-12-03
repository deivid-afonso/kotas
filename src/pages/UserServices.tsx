import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, Clock, Search, Send, Users, X } from "lucide-react";
import { listServices } from "../api/services";
import { cancelRequest, createRequest, listMyRequests, type ServiceRequest } from "../api/requests";
import { ApiError } from "../api/client";
import type { Service } from "../types";
import { brl, formatDate } from "../utils";

export default function UserServices() {
  const [services, setServices] = useState<Service[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listServices(), listMyRequests()])
      .then(([svcs, reqs]) => {
        if (cancelled) return;
        setServices(svcs);
        setRequests(reqs);
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Erro ao carregar serviços.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const handleRequest = async (serviceId: number, serviceName: string) => {
    setSubmitting(serviceId);
    setError(null);
    try {
      await createRequest(serviceId, serviceName);
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao enviar solicitação.");
    } finally {
      setSubmitting(null);
    }
  };

  const handleCancel = async (reqId: number, serviceId: number) => {
    setSubmitting(serviceId);
    setError(null);
    try {
      await cancelRequest(reqId);
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao cancelar solicitação.");
    } finally {
      setSubmitting(null);
    }
  };

  const getStatus = (serviceId: number) => requests.find((r) => r.service_id === serviceId);

  const filtered = useMemo(() => {
    return services.filter(
      (s) =>
        s.name.toLowerCase().includes(query.toLowerCase()) ||
        s.plan.toLowerCase().includes(query.toLowerCase()),
    );
  }, [services, query]);

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">CATÁLOGO DE ASSINATURAS</p>
          <h1>Serviços para compartilhar</h1>
          <p className="muted">
            Escolha os serviços em que deseja participar. Pagamento único anual via PIX após aprovação.
          </p>
        </div>
      </div>

      <div className="toolbar">
        <div className="search">
          <Search size={17} />
          <input
            placeholder="Buscar Netflix, Spotify, Disney..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Buscar serviço"
          />
        </div>
      </div>

      {error && (
        <div className="login-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}
      {loading && <p className="muted">Carregando serviços...</p>}

      <div className="services-grid">
        {filtered.map((s) => {
          const req = getStatus(s.id);
          return (
            <div className="panel service-card kotas-card" key={s.id}>
              <div className="service-card-header">
                <div className="service-logo large" style={{ background: s.color }}>
                  {s.name[0]}
                </div>
                <div style={{ flex: 1 }}>
                  <strong style={{ fontSize: 15, display: "block" }}>{s.name}</strong>
                  <small className="muted">{s.plan}</small>
                </div>
              </div>

              <div className="kotas-price-band">
                <div>
                  <small>Anuidade via PIX</small>
                  <strong>{brl(s.chargeValue)}</strong>
                </div>
                <div className="kotas-monthly-eq">
                  <small>Equivalente</small>
                  <span>{brl(s.chargeValue / 12)}/mês</span>
                </div>
              </div>

              <div className="service-card-body">
                <div className="service-detail">
                  <span>
                    <Users size={13} style={{ verticalAlign: "-2px", marginRight: 4 }} />
                    Participantes ativos
                  </span>
                  <strong>{s.participants}</strong>
                </div>
                <div className="service-detail">
                  <span>
                    <CalendarDays size={13} style={{ verticalAlign: "-2px", marginRight: 4 }} />
                    Próxima renovação
                  </span>
                  <strong>{formatDate(s.renewsAt)}</strong>
                </div>
                {s.notes && <p className="service-notes">{s.notes}</p>}
              </div>

              <div className="service-card-footer">
                {req ? (
                  <div className="request-footer-row">
                    <span className={`request-status ${req.status}`}>
                      {req.status === "solicitado" && (
                        <>
                          <Clock size={14} /> Aguardando aprovação
                        </>
                      )}
                      {req.status === "aprovado" && (
                        <>
                          <Check size={14} /> Você participa deste grupo
                        </>
                      )}
                      {req.status === "recusado" && (
                        <>
                          <X size={14} /> Solicitação recusada
                        </>
                      )}
                    </span>
                    {req.status === "solicitado" && (
                      <button
                        className="secondary-btn tiny-btn"
                        onClick={() => handleCancel(req.id, s.id)}
                        disabled={submitting === s.id}
                      >
                        Cancelar
                      </button>
                    )}
                    {req.status === "recusado" && (
                      <button
                        className="secondary-btn tiny-btn"
                        onClick={() => handleRequest(s.id, s.name)}
                        disabled={submitting === s.id}
                      >
                        Pedir novamente
                      </button>
                    )}
                  </div>
                ) : (
                  <button
                    className="primary-btn"
                    onClick={() => handleRequest(s.id, s.name)}
                    disabled={submitting === s.id}
                  >
                    <Send size={14} />{" "}
                    {submitting === s.id ? "Enviando..." : "Solicitar participação"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
