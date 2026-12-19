import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  Check,
  CopyPlus,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import {
  cloneServiceGroup,
  deleteService,
  listServices,
  toggleServiceOpen,
} from "../api/services";
import { getAppSettings } from "../api/settings";
import { ApiError } from "../api/client";
import type { Service } from "../types";
import {
  brl,
  DEFAULT_SAFETY_MARGIN_PCT,
  formatDate,
  formatServiceDisplayName,
} from "../utils";
import { AddServiceModal } from "../components/AddServiceModal";
import { GroupMembersModal } from "../components/GroupMembersModal";
import { AddManualParticipantModal } from "../components/AddManualParticipantModal";

export default function Services() {
  const [services, setServices] = useState<Service[]>([]);
  const [defaultMargin, setDefaultMargin] = useState(DEFAULT_SAFETY_MARGIN_PCT);
  const [refYear, setRefYear] = useState(() => new Date().getFullYear());
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "closed">("all");
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Service | null>(null);
  const [membersServiceId, setMembersServiceId] = useState<number | null>(null);
  const [manualForServiceId, setManualForServiceId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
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
        setRefYear(settings.reference_year || new Date().getFullYear());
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
    return services.filter((s) => {
      const display = formatServiceDisplayName(s, services).toLowerCase();
      const q = query.trim().toLowerCase();
      if (q && !display.includes(q) && !s.plan.toLowerCase().includes(q)) return false;
      const isOpen = s.isOpen !== false;
      if (statusFilter === "open" && !isOpen) return false;
      if (statusFilter === "closed" && isOpen) return false;
      return true;
    });
  }, [services, query, statusFilter]);

  const openCount = services.filter((s) => s.isOpen !== false).length;
  const closedCount = services.length - openCount;
  const membersService = membersServiceId
    ? services.find((s) => s.id === membersServiceId) ?? null
    : null;

  const handleToggleOpen = async (s: Service) => {
    const nextOpen = s.isOpen === false;
    setBusyId(s.id);
    setError(null);
    setFeedback(null);
    try {
      await toggleServiceOpen(s.id, nextOpen);
      const label = formatServiceDisplayName(s, services);
      setFeedback(
        nextOpen
          ? `Grupo "${label}" reaberto para novas entradas.`
          : `Grupo "${label}" fechado para novas solicitações (membros atuais mantidos).`,
      );
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao alterar status do grupo.");
    } finally {
      setBusyId(null);
    }
  };

  const handleCloneGroup = async (s: Service) => {
    setBusyId(s.id);
    setError(null);
    setFeedback(null);
    try {
      const created = await cloneServiceGroup(s, services);
      setFeedback(
        `Novo grupo "${created.name} · ${created.groupLabel ?? `Grupo ${created.groupNumber}`}" aberto e pronto para receber participantes!`,
      );
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao abrir novo grupo.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (s: Service) => {
    const label = formatServiceDisplayName(s, services);
    if (!window.confirm(`Excluir o grupo "${label}"?`)) return;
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
          <p className="eyebrow">GESTÃO DE GRUPOS</p>
          <h1>Serviços e Grupos</h1>
          <p className="muted">
            Feche ou reabra grupos manualmente, abra novos grupos (Grupo 2, Grupo 3...) e gerencie os membros nominais.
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
            placeholder="Buscar serviço, grupo ou plano..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Buscar serviço"
          />
        </div>
        <div className="filter-pills">
          <button
            className={`filter-btn ${statusFilter === "all" ? "active-filter" : ""}`}
            onClick={() => setStatusFilter("all")}
          >
            Todos ({services.length})
          </button>
          <button
            className={`filter-btn ${statusFilter === "open" ? "active-filter" : ""}`}
            onClick={() => setStatusFilter("open")}
          >
            Abertos ({openCount})
          </button>
          <button
            className={`filter-btn ${statusFilter === "closed" ? "active-filter" : ""}`}
            onClick={() => setStatusFilter("closed")}
          >
            Fechados ({closedCount})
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

      {loading ? (
        <p className="muted" style={{ textAlign: "center", padding: 40 }}>
          Carregando serviços...
        </p>
      ) : (
        <div className="service-cards">
          {filtered.map((s) => {
            const expectedRevenue = s.chargeValue * s.participants;
            const displayName = formatServiceDisplayName(s, services);
            const isOpen = s.isOpen !== false;
            const sameName = services.filter(
              (item) => item.name.trim().toLowerCase() === s.name.trim().toLowerCase(),
            );
            const nextGroupNum = sameName.reduce((m, i) => Math.max(m, i.groupNumber ?? 1), 1) + 1;

            return (
              <div className="service-card panel" key={s.id}>
                <div className="service-card-top">
                  <div className="service-logo large" style={{ background: s.color }}>
                    {s.name[0]}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <h2 style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span>{displayName}</span>
                      <span
                        className={`tag-status ${isOpen ? "ativo" : "pendente"}`}
                        style={{ fontSize: 10, display: "inline-flex", alignItems: "center", gap: 3 }}
                      >
                        {isOpen ? <LockOpen size={10} /> : <Lock size={10} />}
                        {isOpen ? "Aberto" : "Fechado"}
                      </span>
                    </h2>
                    <p>{s.plan}</p>
                  </div>
                  <div className="card-actions">
                    <button
                      className="more-btn"
                      onClick={() => {
                        setEditing(s);
                        setShowModal(true);
                      }}
                      aria-label={`Editar ${displayName}`}
                      title="Editar serviço / grupo"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      className="more-btn danger"
                      onClick={() => handleDelete(s)}
                      aria-label={`Excluir ${displayName}`}
                      title="Excluir grupo"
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
                <div className="row-actions" style={{ flexWrap: "wrap", marginBottom: 12 }}>
                  <button
                    type="button"
                    className="secondary-btn tiny-btn"
                    onClick={() => setMembersServiceId(s.id)}
                  >
                    <Users size={12} /> Participantes ({s.participants})
                  </button>
                  <button
                    type="button"
                    className="secondary-btn tiny-btn"
                    onClick={() => handleToggleOpen(s)}
                    disabled={busyId === s.id}
                  >
                    {isOpen ? <Lock size={12} /> : <LockOpen size={12} />}
                    {isOpen ? "Fechar grupo" : "Reabrir grupo"}
                  </button>
                  <button
                    type="button"
                    className="secondary-btn tiny-btn"
                    onClick={() => handleCloneGroup(s)}
                    disabled={busyId === s.id}
                    title={`Criar ${s.name} · Grupo ${nextGroupNum} com as mesmas configurações`}
                  >
                    <CopyPlus size={12} /> Abrir Grupo {nextGroupNum}
                  </button>
                </div>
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

      {membersService && (
        <GroupMembersModal
          service={membersService}
          allServices={services}
          onClose={() => setMembersServiceId(null)}
          onUpdated={reload}
          onOpenCreateManual={(svcId) => {
            setMembersServiceId(null);
            setManualForServiceId(svcId);
          }}
        />
      )}

      {manualForServiceId !== null && (
        <AddManualParticipantModal
          services={services}
          refYear={refYear}
          initialServiceId={manualForServiceId}
          onClose={() => setManualForServiceId(null)}
          onSaved={(msg) => {
            setFeedback(msg);
            reload();
          }}
        />
      )}
    </>
  );
}
