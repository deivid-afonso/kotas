import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRightLeft,
  Check,
  Lock,
  LockOpen,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { adminAssignToGroup, adminMoveGroup, listAllRequests, updateRequestStatus, type ServiceRequest } from "../api/requests";
import { listUsers, type RegisteredUser } from "../api/users";
import { listAllCharges, markServicePaidInCharge } from "../api/charges";
import { getAppSettings } from "../api/settings";
import { ApiError } from "../api/client";
import type { AnnualCharge, Service } from "../types";
import { formatServiceDisplayName, isServicePaidInCharge } from "../utils";
import { StatusPill } from "./StatusPill";

interface GroupMembersModalProps {
  service: Service;
  allServices: Service[];
  onClose: () => void;
  onUpdated: () => void;
  onOpenCreateManual: (serviceId: number) => void;
}

export function GroupMembersModal({
  service,
  allServices,
  onClose,
  onUpdated,
  onOpenCreateManual,
}: GroupMembersModalProps) {
  const [users, setUsers] = useState<RegisteredUser[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [charges, setCharges] = useState<AnnualCharge[]>([]);
  const [refYear, setRefYear] = useState(() => new Date().getFullYear());
  const [selectedUserId, setSelectedUserId] = useState("");
  const [assignStatus, setAssignStatus] = useState<"pendente" | "pago" | "isento">("pendente");
  const [months, setMonths] = useState(12);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  const displayName = formatServiceDisplayName(service, allServices);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listUsers(), listAllRequests(), listAllCharges(), getAppSettings()])
      .then(([u, r, c, settings]) => {
        if (cancelled) return;
        setUsers(u);
        setRequests(r);
        setCharges(c);
        setRefYear(settings.reference_year || new Date().getFullYear());
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Erro ao carregar membros.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const userById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  const members = useMemo(
    () => requests.filter((r) => r.service_id === service.id && r.status === "aprovado"),
    [requests, service.id],
  );

  const memberUserIds = useMemo(() => new Set(members.map((m) => m.user_id)), [members]);
  const availableUsers = useMemo(
    () => users.filter((u) => !memberUserIds.has(u.id)).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    [users, memberUserIds],
  );

  const siblingGroups = useMemo(
    () =>
      allServices.filter(
        (s) =>
          s.id !== service.id &&
          s.name.trim().toLowerCase() === service.name.trim().toLowerCase(),
      ),
    [allServices, service.id, service.name],
  );

  const handleAssign = async () => {
    if (!selectedUserId) return;
    setBusyKey("assign");
    setError(null);
    setFeedback(null);
    try {
      await adminAssignToGroup({
        userId: selectedUserId,
        serviceId: service.id,
        serviceName: displayName,
        monthsCharged: months,
        isExempt: assignStatus === "isento",
      });
      if (assignStatus === "pago") {
        await markServicePaidInCharge({
          userId: selectedUserId,
          serviceId: service.id,
          serviceName: displayName,
          referenceYear: refYear,
        });
      }
      const u = userById.get(selectedUserId);
      setFeedback(`${u?.name ?? "Participante"} alocado(a) em ${displayName}!`);
      setSelectedUserId("");
      setReloadKey((k) => k + 1);
      onUpdated();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao alocar participante.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleMove = async (req: ServiceRequest, targetServiceId: number) => {
    const targetSvc = allServices.find((s) => s.id === targetServiceId);
    if (!targetSvc) return;
    const targetName = formatServiceDisplayName(targetSvc, allServices);
    setBusyKey(`move-${req.id}`);
    setError(null);
    setFeedback(null);
    try {
      await adminMoveGroup(req.id, targetSvc.id, targetName);
      setFeedback(`${req.user_name ?? "Participante"} movido(a) para ${targetName}.`);
      setReloadKey((k) => k + 1);
      onUpdated();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao mover participante.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemove = async (req: ServiceRequest) => {
    if (!window.confirm(`Remover ${req.user_name ?? "este participante"} de ${displayName}?`)) return;
    setBusyKey(`rem-${req.id}`);
    setError(null);
    setFeedback(null);
    try {
      await updateRequestStatus(req.id, { status: "recusado" });
      setFeedback(`${req.user_name ?? "Participante"} removido(a) de ${displayName}.`);
      setReloadKey((k) => k + 1);
      onUpdated();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao remover participante.");
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Participantes de ${displayName}`}
      onClick={onClose}
    >
      <div
        className="modal"
        style={{ width: "min(680px, 100%)", maxHeight: "92vh", overflowY: "auto" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">
              GESTÃO NOMINAL · {service.isOpen === false ? "GRUPO FECHADO" : "GRUPO ABERTO"}
            </p>
            <h2 style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span>{displayName}</span>
              <span
                className={`tag-status ${service.isOpen === false ? "pendente" : "ativo"}`}
                style={{ fontSize: 11, display: "inline-flex", alignItems: "center", gap: 4 }}
              >
                {service.isOpen === false ? <Lock size={11} /> : <LockOpen size={11} />}
                {service.isOpen === false ? "Fechado" : "Aberto"}
              </span>
            </h2>
            <small className="muted">
              {service.plan} · {members.length} participante{members.length !== 1 ? "s" : ""} ativo
              {members.length !== 1 ? "s" : ""}
            </small>
          </div>
          <button className="close-btn" onClick={onClose} aria-label="Fechar">
            <X />
          </button>
        </div>

        {error && (
          <div className="login-error" role="alert" style={{ marginBottom: 12 }}>
            <AlertCircle size={15} /> {error}
          </div>
        )}
        {feedback && (
          <div className="success-banner" role="status" style={{ marginBottom: 12 }}>
            <Check size={14} /> {feedback}
          </div>
        )}

        <div
          style={{
            padding: "12px 14px",
            borderRadius: 10,
            border: "1px solid var(--border)",
            background: "var(--surface-2, rgba(99, 102, 241, 0.04))",
            marginBottom: 16,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
              marginBottom: 10,
            }}
          >
            <p className="detail-section-title" style={{ display: "flex", alignItems: "center", gap: 6, margin: 0 }}>
              <UserPlus size={13} /> Alocar participante neste grupo
            </p>
            <button
              type="button"
              className="secondary-btn tiny-btn"
              onClick={() => onOpenCreateManual(service.id)}
            >
              <Plus size={12} /> Novo participante manual
            </button>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <select
              aria-label="Escolher participante"
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              style={{ flex: "1 1 200px" }}
            >
              <option value="">
                {availableUsers.length > 0
                  ? "Selecione um participante já cadastrado..."
                  : "Todos os participantes já estão neste grupo"}
              </option>
              {availableUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                  {u.is_registered === false ? " (Manual)" : ""}
                  {u.email ? ` — ${u.email}` : ""}
                </option>
              ))}
            </select>
            <select
              aria-label="Meses cobrados"
              value={months}
              onChange={(e) => setMonths(Number(e.target.value))}
              style={{ width: "auto" }}
            >
              {[12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((m) => (
                <option key={m} value={m}>
                  {m === 12 ? "12m" : `${m}m`}
                </option>
              ))}
            </select>
            <select
              aria-label="Situação inicial"
              value={assignStatus}
              onChange={(e) => setAssignStatus(e.target.value as "pendente" | "pago" | "isento")}
              style={{ width: "auto" }}
            >
              <option value="pendente">Pendente</option>
              <option value="pago">Já pago</option>
              <option value="isento">Isento (R$ 0)</option>
            </select>
            <button
              type="button"
              className="primary-btn"
              onClick={handleAssign}
              disabled={!selectedUserId || busyKey === "assign"}
            >
              {busyKey === "assign" ? "Alocando..." : "Alocar"}
            </button>
          </div>
        </div>

        <div>
          <p className="detail-section-title" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Users size={13} /> Membros nominais ({members.length})
          </p>
          {loading ? (
            <p className="muted" style={{ padding: "14px 0" }}>
              Carregando...
            </p>
          ) : members.length === 0 ? (
            <p className="muted" style={{ fontSize: 12, padding: "12px 0" }}>
              Nenhum participante alocado neste grupo ainda.
            </p>
          ) : (
            <div className="charge-items-list">
              {members.map((m) => {
                const u = userById.get(m.user_id);
                const charge =
                  charges.find((c) => c.user_id === m.user_id && c.reference_year === refYear) ??
                  charges.find((c) => c.user_id === m.user_id);
                const isPaid = !m.is_exempt && isServicePaidInCharge(charge, service.id, service.name);
                const status = m.is_exempt ? "isento" : isPaid ? "pago" : "pendente";

                return (
                  <div className="charge-item-row" key={m.id}>
                    <div>
                      <strong style={{ fontSize: 13 }}>
                        {u?.name ?? m.user_name ?? "Participante"}{" "}
                        {u?.is_registered === false && <small className="margin-badge">Manual</small>}
                      </strong>
                      <small className="muted" style={{ display: "block" }}>
                        {u?.email || u?.phone || "Sem contato informado"}
                        {m.months_charged < 12 ? ` · ${m.months_charged}/12m` : ""}
                      </small>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <StatusPill status={status} />
                      {siblingGroups.length > 0 && (
                        <select
                          aria-label={`Mover ${u?.name ?? "participante"} para outro grupo`}
                          defaultValue=""
                          disabled={busyKey === `move-${m.id}`}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (val) handleMove(m, val);
                            e.target.value = "";
                          }}
                          style={{ width: "auto", fontSize: 11, padding: "4px 8px" }}
                        >
                          <option value="">
                            Mover grupo...
                          </option>
                          {siblingGroups.map((g) => (
                            <option key={g.id} value={g.id}>
                              → {formatServiceDisplayName(g, allServices)}
                            </option>
                          ))}
                        </select>
                      )}
                      {siblingGroups.length === 0 && (
                        <span className="muted" style={{ fontSize: 11, display: "inline-flex", alignItems: "center", gap: 3 }}>
                          <ArrowRightLeft size={11} /> Grupo único
                        </span>
                      )}
                      <button
                        type="button"
                        className="more-btn danger"
                        onClick={() => handleRemove(m)}
                        disabled={busyKey === `rem-${m.id}`}
                        title="Remover deste grupo"
                        aria-label="Remover deste grupo"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="secondary-btn" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
