import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { deleteService, listServices } from "../api/services";
import { getAppSettings } from "../api/settings";
import { ApiError } from "../api/client";
import type { Service } from "../types";
import { brl, DEFAULT_SAFETY_MARGIN_PCT, formatDate } from "../utils";
import { AddServiceModal } from "../components/AddServiceModal";

export default function Services() {
  const [services, setServices] = useState<Service[]>([]);
  const [defaultMargin, setDefaultMargin] = useState(DEFAULT_SAFETY_MARGIN_PCT);
  const [query, setQuery] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Service | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listServices(), getAppSettings()])
      .then(([list, settings]) => {
        if (cancelled) return;
        setServices(list);
        setDefaultMargin(settings.default_safety_margin_pct);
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

  const filtered = useMemo(() => {
    return services.filter(
      (s) =>
        s.name.toLowerCase().includes(query.toLowerCase()) ||
        s.plan.toLowerCase().includes(query.toLowerCase()),
    );
  }, [services, query]);

  const handleDelete = async (s: Service) => {
    if (!window.confirm(`Excluir o serviço "${s.name}"?`)) return;
    try {
      await deleteService(s.id);
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao excluir serviço.");
    }
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">GESTÃO</p>
          <h1>Serviços</h1>
          <p className="muted">
            Administre suas assinaturas anuais, valores por pessoa e datas de renovação.
          </p>
        </div>
        <button
          className="primary-btn"
          onClick={() => {
            setEditing(null);
            setShowModal(true);
          }}
        >
          <Plus size={17} /> Adicionar serviço
        </button>
      </div>

      <div className="toolbar">
        <div className="search">
          <Search size={17} />
          <input
            placeholder="Buscar serviço ou plano..."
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

      {loading ? (
        <p className="muted" style={{ textAlign: "center", padding: 40 }}>
          Carregando serviços...
        </p>
      ) : (
        <div className="service-cards">
          {filtered.map((s) => {
            const expectedRevenue = s.chargeValue * s.participants;
            return (
              <div className="service-card panel" key={s.id}>
                <div className="service-card-top">
                  <div className="service-logo large" style={{ background: s.color }}>
                    {s.name[0]}
                  </div>
                  <div>
                    <h2>{s.name}</h2>
                    <p>{s.plan}</p>
                  </div>
                  <div className="card-actions">
                    <button
                      className="more-btn"
                      onClick={() => {
                        setEditing(s);
                        setShowModal(true);
                      }}
                      aria-label={`Editar ${s.name}`}
                      title="Editar serviço"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      className="more-btn danger"
                      onClick={() => handleDelete(s)}
                      aria-label={`Excluir ${s.name}`}
                      title="Excluir serviço"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
                <div className="service-finance">
                  <div>
                    <small>Anuidade contratada</small>
                    <strong>{brl(s.annualValue)}</strong>
                  </div>
                  <div>
                    <small>Anuidade por amigo (PIX)</small>
                    <strong className="positive">{brl(s.chargeValue)}</strong>
                    <span className="muted-sub">≈ {brl(s.chargeValue / 12)}/mês</span>
                  </div>
                </div>
                <div className="service-meta">
                  <span>
                    <CalendarDays size={15} /> Renova em <b>{formatDate(s.renewsAt)}</b>
                  </span>
                  <span>
                    <Users size={15} />{" "}
                    <b>
                      {s.participants} participante{s.participants !== 1 ? "s" : ""}
                    </b>
                  </span>
                </div>
                {s.notes && (
                  <p className="service-notes" style={{ marginBottom: 12 }}>
                    {s.notes}
                  </p>
                )}
                <div className="service-card-footer">
                  <span>Previsto com ativos ({s.participants})</span>
                  <b>
                    {s.participants > 0
                      ? `${brl(expectedRevenue)} (${expectedRevenue >= s.annualValue ? "cobre 100%" : `falta ${brl(s.annualValue - expectedRevenue)}`})`
                      : "Sem participantes ainda"}
                  </b>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <AddServiceModal
          service={editing}
          defaultMarginPct={defaultMargin}
          onClose={() => {
            setShowModal(false);
            setEditing(null);
          }}
          onSaved={reload}
        />
      )}
    </>
  );
}
