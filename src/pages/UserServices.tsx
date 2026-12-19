import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, CalendarDays, Check, Clock, Search, Send, Users, WalletCards, X } from "lucide-react";
import { listServices } from "../api/services";
import { cancelRequest, createRequest, listMyRequests, type ServiceRequest } from "../api/requests";
import { ApiError } from "../api/client";
import type { Service } from "../types";
import {
  brl,
  brlFromCents,
  calcProportionalCents,
  formatDate,
  formatServiceDisplayName,
  toCents,
} from "../utils";

export default function UserServices() {
  const navigate = useNavigate();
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

  const selectionSummary = useMemo(() => {
    const svcById = new Map(services.map((s) => [s.id, s]));
    let approvedCount = 0;
    let pendingCount = 0;
    let approvedCents = 0;
    let pendingCents = 0;

    for (const r of requests) {
      const svc = svcById.get(r.service_id);
      if (!svc) continue;
      if (r.status === "aprovado") {
        approvedCount++;
        if (!r.is_exempt) {
          approvedCents += calcProportionalCents(
            r.custom_charge_cents ?? toCents(svc.chargeValue),
            r.months_charged || 12,
          );
        }
      } else if (r.status === "solicitado") {
        pendingCount++;
        pendingCents += toCents(svc.chargeValue);
      }
    }

    return {
      totalCount: approvedCount + pendingCount,
      approvedCount,
      pendingCount,
      approvedCents,
      pendingCents,
      totalCents: approvedCents + pendingCents,
    };
  }, [services, requests]);

  const filtered = useMemo(() => {
    const reqBySvc = new Map(requests.map((r) => [r.service_id, r]));
    return services.filter((s) => {
      const myReq = reqBySvc.get(s.id);
      const isParticipantOrPending =
        myReq && (myReq.status === "aprovado" || myReq.status === "solicitado");
      // Grupos fechados aparecem apenas para quem já participa (ou tem pedido pendente) neles
      if (s.isOpen === false && !isParticipantOrPending) return false;

      const display = formatServiceDisplayName(s, services).toLowerCase();
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return display.includes(q) || s.plan.toLowerCase().includes(q);
    });
  }, [services, requests, query]);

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

      {selectionSummary.totalCount > 0 && (
        <div className="selection-summary-card panel" role="region" aria-label="Resumo da seleção">
          <div className="selection-summary-left">
            <div className="selection-summary-icon">
              <WalletCards size={20} />
            </div>
            <div>
              <span className="selection-summary-eyebrow">
                {selectionSummary.totalCount} serviço{selectionSummary.totalCount !== 1 ? "s" : ""} selecionado
                {selectionSummary.totalCount !== 1 ? "s" : ""}
                {selectionSummary.approvedCount > 0 && ` · ${selectionSummary.approvedCount} aprovado${selectionSummary.approvedCount !== 1 ? "s" : ""}`}
                {selectionSummary.pendingCount > 0 && ` · ${selectionSummary.pendingCount} em aprovação`}
              </span>
              <div className="selection-summary-amount">
                <strong>{brlFromCents(selectionSummary.totalCents)}</strong>
                <span>anuidade prevista (≈ {brl(selectionSummary.totalCents / 100 / 12)}/mês)</span>
              </div>
            </div>
          </div>
          <div className="selection-summary-actions">
            <button type="button" className="secondary-btn" onClick={() => navigate("/")}>
              Ver painel
            </button>
            <button type="button" className="primary-btn" onClick={() => navigate("/charges")}>
              Ir para PIX <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      <div className="toolbar">
        <div className="search">
          <Search size={17} />
          <input
            placeholder="Buscar Netflix, Spotify, Duolingo, Disney..."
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

      <div className={`services-grid ${selectionSummary.totalCount > 0 ? "has-floating-bar" : ""}`}>
        {filtered.map((s) => {
          const req = getStatus(s.id);
          const displayName = formatServiceDisplayName(s, services);
          return (
            <div className="panel service-card kotas-card" key={s.id}>
              <div className="service-card-header">
                <div className="service-logo large" style={{ background: s.color }}>
                  {s.name[0]}
                </div>
                <div style={{ flex: 1 }}>
                  <strong style={{ fontSize: 15, display: "block" }}>{displayName}</strong>
                  <small className="muted">
                    {s.plan}
                    {s.isOpen === false ? " · Grupo fechado" : ""}
                  </small>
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

      {selectionSummary.totalCount > 0 && (
        <div className="floating-selection-bar" role="status">
          <div>
            <small>
              {selectionSummary.totalCount} selecionado{selectionSummary.totalCount !== 1 ? "s" : ""} · Total anual PIX
            </small>
            <strong>
              {brlFromCents(selectionSummary.totalCents)}{" "}
              <span>({brl(selectionSummary.totalCents / 100 / 12)}/mês)</span>
            </strong>
          </div>
          <button type="button" className="primary-btn" onClick={() => navigate("/charges")}>
            Ver PIX <ArrowRight size={14} />
          </button>
        </div>
      )}
    </>
  );
}
