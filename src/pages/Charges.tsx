import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDownToLine,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  ExternalLink,
  Layers,
  MessageCircle,
  Plus,
  QrCode,
  Receipt,
  Search,
  Trash2,
  Users,
  WalletCards,
} from "lucide-react";
import {
  deleteCharge,
  generateAnnualCharges,
  getReceiptSignedUrl,
  listAllCharges,
  updateChargeStatus,
} from "../api/charges";
import { listAllRequests, type ServiceRequest } from "../api/requests";
import { listServices } from "../api/services";
import { getAppSettings } from "../api/settings";
import { listUsers, type RegisteredUser } from "../api/users";
import { ApiError } from "../api/client";
import { generatePixBrCode } from "../lib/pix";
import type { AnnualCharge, AppSettings, ChargeStatus, Service } from "../types";
import {
  brl,
  brlFromCents,
  buildChargePixTxid,
  buildInstallmentSchedule,
  buildWhatsAppUrl,
  calcProportionalCents,
  defaultDueDateISO,
  formatDate,
  getPaidCents,
  getPaymentProgressPct,
  getRemainingCents,
  isChargeOverdue,
  isServicePaidInCharge,
  toCents,
} from "../utils";
import { Metric } from "../components/Metric";
import { StatusPill } from "../components/StatusPill";
import { PixQrModal } from "../components/PixQrModal";
import { PaymentModal } from "../components/PaymentModal";
import { DEFAULT_SETTINGS } from "../data";

type ViewMode = "charges" | "by_name" | "by_app";
type SortMode = "debt_desc" | "name_asc" | "due_asc" | "total_desc";

export default function Charges() {
  const [viewMode, setViewMode] = useState<ViewMode>("charges");
  const [charges, setCharges] = useState<AnnualCharge[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [users, setUsers] = useState<RegisteredUser[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [serviceFilter, setServiceFilter] = useState<string>("all");
  const [yearFilter, setYearFilter] = useState<string>("all");
  const [onlyPending, setOnlyPending] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>("debt_desc");

  const [expandedNames, setExpandedNames] = useState<Record<string, boolean>>({});
  const [expandedApps, setExpandedApps] = useState<Record<number, boolean>>({});

  const [refYear, setRefYear] = useState(new Date().getFullYear());
  const [dueDate, setDueDate] = useState(() => defaultDueDateISO());
  const [generating, setGenerating] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedPixId, setSelectedPixId] = useState<number | null>(null);
  const [selectedPaymentId, setSelectedPaymentId] = useState<number | null>(null);

  const selectedPix = selectedPixId ? charges.find((c) => c.id === selectedPixId) ?? null : null;
  const selectedPayment = selectedPaymentId
    ? charges.find((c) => c.id === selectedPaymentId) ?? null
    : null;

  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listAllCharges(), listServices(), listAllRequests(), listUsers(), getAppSettings()])
      .then(([c, svcs, reqs, usrs, s]) => {
        if (cancelled) return;
        setCharges(c);
        setServices(svcs);
        setRequests(reqs);
        setUsers(usrs);
        setSettings(s);
        setRefYear(s.reference_year || new Date().getFullYear());
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Erro ao carregar dados financeiros.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const userById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const serviceById = useMemo(() => new Map(services.map((s) => [s.id, s])), [services]);

  const availableYears = useMemo(() => {
    const set = new Set<number>(charges.map((c) => c.reference_year));
    return Array.from(set).sort((a, b) => b - a);
  }, [charges]);

  const handleGenerate = async () => {
    if (!dueDate) {
      setError("Informe uma data de vencimento válida.");
      return;
    }
    setGenerating(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await generateAnnualCharges(refYear, dueDate);
      reload();
      if (res.created === 0 && res.updated === 0) {
        setFeedback(
          res.skippedPaid > 0
            ? `Todas as cobranças de ${refYear} já estão pagas, parciais ou em análise (${res.skippedPaid}).`
            : "Nenhum participante aprovado encontrado para gerar cobranças.",
        );
      } else {
        setFeedback(
          `Ciclo ${refYear} atualizado: ${res.created} nova(s), ${res.updated} atualizada(s)${res.skippedPaid > 0 ? `, ${res.skippedPaid} paga(s)/parcial(is) preservada(s)` : ""}.`,
        );
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao gerar cobranças.");
    } finally {
      setGenerating(false);
    }
  };

  const handleStatus = async (id: number, status: ChargeStatus) => {
    try {
      await updateChargeStatus(id, status);
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao atualizar cobrança.");
    }
  };

  const handleOpenReceipt = async (receiptUrl: string) => {
    try {
      const signed = await getReceiptSignedUrl(receiptUrl);
      if (signed) window.open(signed, "_blank", "noopener,noreferrer");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não foi possível abrir o comprovante.");
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm("Remover esta cobrança e seu histórico de parcelas?")) return;
    try {
      await deleteCharge(id);
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao remover cobrança.");
    }
  };

  const handleWhatsAppReminder = async (charge: AnnualCharge) => {
    const remaining = getRemainingCents(charge);
    if (remaining <= 0) return;
    const paid = getPaidCents(charge);
    const user = userById.get(charge.user_id);
    const serviceNames = charge.items.map((i) => i.service_name).join(", ");
    const txid = `${charge.pix_txid || `ASSINA${charge.reference_year}C${charge.id}`}P${charge.payments.length + 1}`.slice(0, 25);
    const schedule = buildInstallmentSchedule(charge);
    const nextInst = schedule.find((i) => i.remaining_cents > 0) ?? null;
    const pixAmountCents = nextInst ? nextInst.remaining_cents : remaining;
    const pixCode = settings.pix_key
      ? generatePixBrCode({
          pixKey: settings.pix_key,
          keyType: settings.pix_key_type,
          receiverName: settings.pix_receiver_name,
          receiverCity: settings.pix_receiver_city,
          amount: pixAmountCents / 100,
          txid,
          description: nextInst
            ? `Parcela ${nextInst.number}/${nextInst.total} ${charge.reference_year}`
            : `Anuidade ${charge.reference_year}`,
        })
      : "";

    const lines = [
      `Olá ${charge.participant_name.split(" ")[0]}! Tudo bem?`,
      `Passando o resumo da sua anuidade ${charge.reference_year} no Assina (${serviceNames}):`,
      paid > 0
        ? `• Total: ${brlFromCents(charge.total_cents)} | Já pago: ${brlFromCents(paid)} | *Saldo restante: ${brlFromCents(remaining)}*`
        : `• *Valor anual: ${brlFromCents(remaining)}*`,
      nextInst
        ? `• *Parcelamento (${nextInst.total}x):* Próxima parcela ${nextInst.number}ª/${nextInst.total}ª de *${brlFromCents(nextInst.remaining_cents)}* (venc. ${formatDate(nextInst.due_date)})`
        : `• Vencimento: ${formatDate(charge.due_date)}`,
    ];
    if (pixCode) {
      lines.push("", "PIX Copia e Cola (valor exato):", pixCode);
    }
    if (settings.pix_link && /^https?:\/\//i.test(settings.pix_link.trim())) {
      lines.push("", `Link PIX: ${settings.pix_link.trim()}`);
    }
    const msg = lines.join("\n");

    const url = buildWhatsAppUrl(user?.phone, msg);
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }

    try {
      await navigator.clipboard.writeText(msg);
      setFeedback(`Mensagem de cobrança de ${charge.participant_name} copiada (sem WhatsApp cadastrado).`);
    } catch {
      setError("Não foi possível copiar a mensagem automaticamente.");
    }
  };

  // 1) Dataset filtrado: Por Cobrança
  const filteredCharges = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = charges.filter((c) => {
      if (yearFilter !== "all" && String(c.reference_year) !== yearFilter) return false;
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (onlyPending && getRemainingCents(c) <= 0) return false;
      if (
        serviceFilter !== "all" &&
        !c.items.some((it) => String(it.service_id) === serviceFilter)
      ) {
        return false;
      }
      if (q) {
        const matchName = c.participant_name.toLowerCase().includes(q);
        const matchYear = String(c.reference_year).includes(q);
        const matchSvc = c.items.some((it) => it.service_name.toLowerCase().includes(q));
        if (!matchName && !matchYear && !matchSvc) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "debt_desc") return getRemainingCents(b) - getRemainingCents(a);
      if (sortBy === "name_asc") return a.participant_name.localeCompare(b.participant_name, "pt-BR");
      if (sortBy === "due_asc") return a.due_date.localeCompare(b.due_date);
      return b.total_cents - a.total_cents;
    });
  }, [charges, query, statusFilter, serviceFilter, yearFilter, onlyPending, sortBy]);

  // 2) Dataset consolidado: Por Nome (Participante)
  const byNameRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const approvedByUser = new Map<string, ServiceRequest[]>();
    for (const r of requests) {
      if (r.status !== "aprovado") continue;
      const arr = approvedByUser.get(r.user_id) ?? [];
      arr.push(r);
      approvedByUser.set(r.user_id, arr);
    }

    const userIds = new Set<string>([
      ...charges.map((c) => c.user_id),
      ...approvedByUser.keys(),
    ]);

    const rows = Array.from(userIds).map((userId) => {
      const profile = userById.get(userId);
      const userCharges = charges.filter(
        (c) => c.user_id === userId && (yearFilter === "all" || String(c.reference_year) === yearFilter),
      );
      const userReqs = approvedByUser.get(userId) ?? [];
      const name = profile?.name ?? userCharges[0]?.participant_name ?? userReqs[0]?.user_name ?? "Participante";
      const email = profile?.email ?? userReqs[0]?.user_email ?? "";
      const phone = profile?.phone ?? "";

      const totalCents = userCharges.reduce((s, c) => s + c.total_cents, 0);
      const paidCents = userCharges.reduce((s, c) => s + getPaidCents(c), 0);
      const remainingCents = userCharges.reduce((s, c) => s + getRemainingCents(c), 0);
      const estimatedUnbilledCents =
        userCharges.length === 0
          ? userReqs.reduce((sum, r) => {
              const svc = serviceById.get(r.service_id);
              if (!svc || r.is_exempt) return sum;
              return (
                sum +
                calcProportionalCents(r.custom_charge_cents ?? toCents(svc.chargeValue), r.months_charged || 12)
              );
            }, 0)
          : 0;

      const hasOverdue = userCharges.some((c) => isChargeOverdue(c));
      const hasAwaiting = userCharges.some((c) => c.status === "aguardando_confirmacao");
      const hasPartial = userCharges.some((c) => c.status === "parcial");

      let aggregatedStatus: string = "sem_cobranca";
      if (userCharges.length > 0) {
        if (remainingCents === 0) {
          aggregatedStatus = totalCents === 0 ? "isento" : "pago";
        } else if (hasOverdue) {
          aggregatedStatus = "vencido";
        } else if (hasAwaiting) {
          aggregatedStatus = "aguardando_confirmacao";
        } else if (hasPartial || paidCents > 0) {
          aggregatedStatus = "parcial";
        } else {
          aggregatedStatus = "pendente";
        }
      }

      const appNames = Array.from(
        new Set([
          ...userReqs.map((r) => r.service_name),
          ...userCharges.flatMap((c) => c.items.map((i) => i.service_name)),
        ]),
      );
      const appIds = new Set<number>([
        ...userReqs.map((r) => r.service_id),
        ...userCharges.flatMap((c) => c.items.map((i) => i.service_id)),
      ]);

      const pct =
        totalCents > 0
          ? Math.min(100, Math.round((paidCents / totalCents) * 100))
          : aggregatedStatus === "isento"
            ? 100
            : 0;

      return {
        userId,
        name,
        email,
        phone,
        appNames,
        appIds,
        charges: userCharges,
        totalCents,
        paidCents,
        remainingCents,
        estimatedUnbilledCents,
        pct,
        status: aggregatedStatus,
      };
    });

    return rows
      .filter((r) => {
        if (statusFilter !== "all" && r.status !== statusFilter) return false;
        if (onlyPending && r.remainingCents <= 0 && r.estimatedUnbilledCents <= 0) return false;
        if (serviceFilter !== "all" && !r.appIds.has(Number(serviceFilter))) return false;
        if (q) {
          const match =
            r.name.toLowerCase().includes(q) ||
            r.email.toLowerCase().includes(q) ||
            r.appNames.some((a) => a.toLowerCase().includes(q));
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "name_asc") return a.name.localeCompare(b.name, "pt-BR");
        if (sortBy === "total_desc") return b.totalCents - a.totalCents;
        return (b.remainingCents || b.estimatedUnbilledCents) - (a.remainingCents || a.estimatedUnbilledCents);
      });
  }, [charges, requests, userById, serviceById, query, statusFilter, serviceFilter, yearFilter, onlyPending, sortBy]);

  // 3) Dataset consolidado: Por App / Serviço
  const byAppRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const activeCharges = charges.filter(
      (c) => yearFilter === "all" || String(c.reference_year) === yearFilter,
    );

    const rows = services.map((svc) => {
      const approvedReqs = requests.filter(
        (r) => r.service_id === svc.id && r.status === "aprovado",
      );

      const members = approvedReqs.map((req) => {
        const user = userById.get(req.user_id);
        const charge = activeCharges.find(
          (c) => c.user_id === req.user_id && c.items.some((it) => it.service_id === svc.id),
        );
        const item = charge?.items.find((it) => it.service_id === svc.id);
        const itemCents = item
          ? item.base_cents + item.adjustment_cents
          : req.is_exempt
            ? 0
            : calcProportionalCents(req.custom_charge_cents ?? toCents(svc.chargeValue), req.months_charged || 12);

        const explicitlyPaid = Boolean(
          charge && !req.is_exempt && isServicePaidInCharge(charge, svc.id, svc.name),
        );
        const ratio =
          charge && charge.total_cents > 0 ? Math.min(1, getPaidCents(charge) / charge.total_cents) : 0;
        const paidPartCents = req.is_exempt
          ? 0
          : explicitlyPaid
            ? itemCents
            : Math.round(itemCents * ratio);
        const remainingPartCents = req.is_exempt ? 0 : Math.max(0, itemCents - paidPartCents);
        const status = req.is_exempt
          ? "isento"
          : explicitlyPaid
            ? "pago"
            : charge
              ? charge.status === "parcial" && !explicitlyPaid
                ? "pendente"
                : charge.status
              : "sem_cobranca";

        return {
          userId: req.user_id,
          name: user?.name ?? req.user_name ?? "Participante",
          email: user?.email ?? req.user_email ?? "",
          phone: user?.phone ?? "",
          itemCents,
          paidPartCents,
          remainingPartCents,
          status,
          charge: charge ?? null,
        };
      });

      const billedCents = members.reduce((s, m) => s + m.itemCents, 0);
      const paidCents = members.reduce((s, m) => s + m.paidPartCents, 0);
      const remainingCents = members.reduce((s, m) => s + m.remainingPartCents, 0);
      const pendingMembersCount = members.filter((m) => m.remainingPartCents > 0).length;
      const pct = billedCents > 0 ? Math.min(100, Math.round((paidCents / billedCents) * 100)) : 0;

      return {
        service: svc,
        members,
        billedCents,
        paidCents,
        remainingCents,
        pendingMembersCount,
        pct,
      };
    });

    return rows
      .filter((r) => {
        if (serviceFilter !== "all" && String(r.service.id) !== serviceFilter) return false;
        if (onlyPending && r.remainingCents <= 0) return false;
        if (
          statusFilter !== "all" &&
          !r.members.some((m) => m.status === statusFilter)
        ) {
          return false;
        }
        if (q) {
          const matchSvc =
            r.service.name.toLowerCase().includes(q) || r.service.plan.toLowerCase().includes(q);
          const matchMember = r.members.some((m) => m.name.toLowerCase().includes(q));
          if (!matchSvc && !matchMember) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "name_asc") return a.service.name.localeCompare(b.service.name, "pt-BR");
        if (sortBy === "total_desc") return b.billedCents - a.billedCents;
        return b.remainingCents - a.remainingCents;
      });
  }, [services, requests, charges, userById, query, statusFilter, serviceFilter, yearFilter, onlyPending, sortBy]);

  // KPIs dinâmicos conforme os filtros de cobrança
  const kpis = useMemo(() => {
    const scope = filteredCharges.filter((c) => c.status !== "cancelado" && c.status !== "isento");
    const totalCents = scope.reduce((s, c) => s + c.total_cents, 0);
    const paidCents = scope.reduce((s, c) => s + getPaidCents(c), 0);
    const remainingCents = scope.reduce((s, c) => s + getRemainingCents(c), 0);
    const overdueScope = scope.filter((c) => isChargeOverdue(c));
    const overdueCents = overdueScope.reduce((s, c) => s + getRemainingCents(c), 0);
    const partialCount = scope.filter((c) => c.status === "parcial").length;
    const paidPct = totalCents > 0 ? Math.round((paidCents / totalCents) * 100) : 0;

    return {
      count: scope.length,
      totalCents,
      paidCents,
      remainingCents,
      overdueCents,
      overdueCount: overdueScope.length,
      partialCount,
      paidPct,
    };
  }, [filteredCharges]);

  const handleExportCsv = () => {
    let header: string[];
    let rows: string[][];
    const fmt = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

    if (viewMode === "charges") {
      header = ["Participante", "Ciclo", "Servicos", "Vencimento", "Total (R$)", "Pago (R$)", "Restante (R$)", "Status"];
      rows = filteredCharges.map((c) => [
        `"${c.participant_name}"`,
        String(c.reference_year),
        `"${c.items.map((i) => i.service_name).join(", ")}"`,
        formatDate(c.due_date),
        fmt(c.total_cents),
        fmt(getPaidCents(c)),
        fmt(getRemainingCents(c)),
        c.status,
      ]);
    } else if (viewMode === "by_name") {
      header = ["Participante", "Email", "WhatsApp", "Servicos", "Total Cobrado (R$)", "Pago (R$)", "Saldo Devedor (R$)", "Status"];
      rows = byNameRows.map((r) => [
        `"${r.name}"`,
        `"${r.email}"`,
        `"${r.phone}"`,
        `"${r.appNames.join(", ")}"`,
        fmt(r.totalCents),
        fmt(r.paidCents),
        fmt(r.remainingCents),
        r.status,
      ]);
    } else {
      header = ["App / Servico", "Plano", "Participantes", "Custo Anual (R$)", "Total Cobrado (R$)", "Recebido Est. (R$)", "Pendente (R$)"];
      rows = byAppRows.map((r) => [
        `"${r.service.name}"`,
        `"${r.service.plan}"`,
        String(r.members.length),
        r.service.annualValue.toFixed(2).replace(".", ","),
        fmt(r.billedCents),
        fmt(r.paidCents),
        fmt(r.remainingCents),
      ]);
    }

    const csv = [header.join(";"), ...rows.map((r) => r.join(";"))].join("\n");
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `assina-${viewMode}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">FINANCEIRO ENTERPRISE</p>
          <h1>Cobranças e Pendências</h1>
          <p className="muted">
            Audite pagamentos integrais e parciais por cobrança, por nome do amigo ou por app.
          </p>
        </div>
        <div className="generate-controls">
          <input
            type="number"
            value={refYear}
            onChange={(e) => setRefYear(Number(e.target.value))}
            style={{ width: 82 }}
            aria-label="Ano de referência"
          />
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            aria-label="Data de vencimento"
          />
          <button className="primary-btn" onClick={handleGenerate} disabled={generating}>
            <Plus size={17} /> {generating ? "Gerando..." : "Gerar cobranças"}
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

      <div className="metric-grid compact" aria-label="Resumo financeiro">
        <Metric
          label="Total cobrado (filtro)"
          value={brlFromCents(kpis.totalCents)}
          detail={`${kpis.count} cobrança${kpis.count !== 1 ? "s" : ""}`}
          tone="blue"
          icon={WalletCards}
        />
        <Metric
          label="Recebido via PIX"
          value={brlFromCents(kpis.paidCents)}
          detail={`${kpis.paidPct}% quitado${kpis.partialCount > 0 ? ` · ${kpis.partialCount} parcial(is)` : ""}`}
          tone="green"
          icon={Check}
        />
        <Metric
          label="Saldo a receber"
          value={brlFromCents(kpis.remainingCents)}
          detail={kpis.remainingCents > 0 ? "Inclui saldos parciais" : "Tudo quitado"}
          tone="yellow"
          icon={CircleDollarSign}
        />
        <Metric
          label="Em atraso"
          value={brlFromCents(kpis.overdueCents)}
          detail={
            kpis.overdueCount > 0
              ? `${kpis.overdueCount} cobrança${kpis.overdueCount !== 1 ? "s" : ""} vencida${kpis.overdueCount !== 1 ? "s" : ""}`
              : "Nenhuma vencida"
          }
          tone="red"
          icon={AlertCircle}
        />
      </div>

      {/* Barra de Visões Enterprise */}
      <div className="enterprise-tabs-bar">
        <div className="view-tabs" role="tablist" aria-label="Modo de visualização">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "charges"}
            className={`view-tab ${viewMode === "charges" ? "active" : ""}`}
            onClick={() => setViewMode("charges")}
          >
            <Receipt size={15} /> Por Cobrança ({filteredCharges.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "by_name"}
            className={`view-tab ${viewMode === "by_name" ? "active" : ""}`}
            onClick={() => setViewMode("by_name")}
          >
            <Users size={15} /> Por Nome ({byNameRows.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "by_app"}
            className={`view-tab ${viewMode === "by_app" ? "active" : ""}`}
            onClick={() => setViewMode("by_app")}
          >
            <Layers size={15} /> Por App ({byAppRows.length})
          </button>
        </div>

        <button type="button" className="secondary-btn" onClick={handleExportCsv}>
          <ArrowDownToLine size={15} /> Exportar CSV
        </button>
      </div>

      <div className="panel table-wrap">
        <div className="enterprise-filters">
          <div className="search" style={{ flex: 1, minWidth: 200 }}>
            <Search size={17} />
            <input
              placeholder="Buscar por nome, app ou ciclo..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Buscar cobrança"
            />
          </div>

          <button
            type="button"
            className={`filter-btn ${onlyPending ? "active-filter" : ""}`}
            onClick={() => setOnlyPending((v) => !v)}
          >
            Somente pendências
          </button>

          {availableYears.length > 0 && (
            <select
              className="filter-btn"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              aria-label="Filtrar por ciclo"
            >
              <option value="all">Todos os ciclos</option>
              {availableYears.map((y) => (
                <option key={y} value={String(y)}>
                  Ciclo {y}
                </option>
              ))}
            </select>
          )}

          <select
            className="filter-btn"
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value)}
            aria-label="Filtrar por app"
          >
            <option value="all">Todos os apps</option>
            {services.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            className="filter-btn"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filtrar por status"
          >
            <option value="all">Todos os status</option>
            <option value="pendente">Pendente</option>
            <option value="parcial">Parcial</option>
            <option value="aguardando_confirmacao">Aguardando confirmação</option>
            <option value="vencido">Vencido</option>
            <option value="pago">Pago</option>
            <option value="isento">Isento</option>
          </select>

          <select
            className="filter-btn"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortMode)}
            aria-label="Ordenar por"
          >
            <option value="debt_desc">Maior saldo devedor</option>
            <option value="name_asc">Nome (A–Z)</option>
            {viewMode === "charges" && <option value="due_asc">Vencimento</option>}
            <option value="total_desc">Maior valor total</option>
          </select>
        </div>

        {loading ? (
          <p className="muted" style={{ textAlign: "center", padding: 40 }}>
            Carregando...
          </p>
        ) : viewMode === "charges" ? (
          filteredCharges.length === 0 ? (
            <p className="muted" style={{ textAlign: "center", padding: 40 }}>
              Nenhuma cobrança encontrada com os filtros atuais.
            </p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Participante</th>
                  <th>Ciclo</th>
                  <th>Apps incluídos</th>
                  <th>Vencimento</th>
                  <th>Pago / Total</th>
                  <th>Status</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {filteredCharges.map((c) => {
                  const paid = getPaidCents(c);
                  const remaining = getRemainingCents(c);
                  const pct = getPaymentProgressPct(c);
                  const overdue = isChargeOverdue(c);
                  const schedule = buildInstallmentSchedule(c);
                  const paidInstallments = schedule.filter((i) => i.status === "pago").length;
                  return (
                    <tr key={c.id}>
                      <td>
                        <div className="person">
                          <div className="person-avatar">
                            {c.participant_name
                              .split(" ")
                              .map((n) => n[0])
                              .slice(0, 2)
                              .join("")}
                          </div>
                          <div>
                            <strong>{c.participant_name}</strong>
                            {schedule.length > 0 && (
                              <small style={{ color: "var(--accent, #6366f1)", fontWeight: 600 }}>
                                Parcelado {schedule.length}x ({paidInstallments}/{schedule.length} pagas)
                              </small>
                            )}
                            {c.receipt_note && <small>Obs.: {c.receipt_note}</small>}
                            {c.payments.length > 0 && (
                              <small>
                                {c.payments.length} pagamento{c.payments.length > 1 ? "s" : ""} registrado
                                {c.payments.length > 1 ? "s" : ""}
                              </small>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>Anuidade {c.reference_year}</td>
                      <td>
                        <div className="service-tags">
                          {c.items.map((it, idx) => (
                            <span key={`${c.id}-${it.service_id}-${idx}`} style={{ borderColor: "#cbd5e1" }}>
                              {it.service_name}
                              {it.months_charged < 12 ? ` (${it.months_charged}m)` : ""}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td>
                        <span className={overdue ? "negative" : ""}>{formatDate(c.due_date)}</span>
                        {overdue && c.status !== "vencido" && (
                          <small className="negative" style={{ display: "block", fontSize: 10 }}>
                            Em atraso
                          </small>
                        )}
                      </td>
                      <td style={{ minWidth: 165 }}>
                        <div className="mini-pay-cell">
                          <div>
                            <b>{brlFromCents(paid)}</b>{" "}
                            <span className="muted">/ {brlFromCents(c.total_cents)}</span>
                          </div>
                          <div className="progress" style={{ marginTop: 5 }}>
                            <span
                              style={{
                                width: `${pct}%`,
                                background: pct === 100 ? "#16a36b" : paid > 0 ? "#6366f1" : "#64748b",
                              }}
                            />
                          </div>
                          {remaining > 0 && (
                            <small className="muted" style={{ display: "block", marginTop: 3 }}>
                              Falta <b className="negative">{brlFromCents(remaining)}</b>
                            </small>
                          )}
                        </div>
                      </td>
                      <td>
                        <StatusPill status={c.status} />
                      </td>
                      <td>
                        <div className="row-actions" style={{ flexWrap: "wrap" }}>
                          {c.status !== "isento" && (
                            <button
                              className="secondary-btn tiny-btn"
                              onClick={() => setSelectedPaymentId(c.id)}
                              title="Configurar parcelamento manual, registrar pagamento parcial ou ver histórico"
                            >
                              <CircleDollarSign size={13} /> {remaining > 0 ? "Parcelas" : "Histórico"}
                            </button>
                          )}
                          {remaining > 0 && (
                            <>
                              <button
                                className="secondary-btn tiny-btn"
                                onClick={() => setSelectedPixId(c.id)}
                                title="Gerar QR Code PIX pelo saldo restante"
                              >
                                <QrCode size={13} /> PIX
                              </button>
                              <button
                                className="secondary-btn tiny-btn"
                                onClick={() => handleWhatsAppReminder(c)}
                                title="Enviar lembrete PIX no WhatsApp"
                              >
                                <MessageCircle size={13} /> WhatsApp
                              </button>
                            </>
                          )}
                          {c.receipt_url && (
                            <button
                              className="secondary-btn tiny-btn"
                              onClick={() => handleOpenReceipt(c.receipt_url!)}
                              title="Abrir comprovante enviado"
                            >
                              <ExternalLink size={13} /> Comprovante
                            </button>
                          )}
                          {remaining > 0 && c.status !== "isento" && (
                            <button
                              className="approve"
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Confirmar quitação total do saldo restante (${brlFromCents(remaining)}) de ${c.participant_name}?`,
                                  )
                                ) {
                                  handleStatus(c.id, "pago");
                                }
                              }}
                              title="Quitar saldo restante em 1 clique"
                            >
                              <Check size={13} /> Quitar
                            </button>
                          )}
                          <button
                            className="more-btn danger"
                            onClick={() => handleDelete(c.id)}
                            aria-label={`Excluir cobrança de ${c.participant_name}`}
                            title="Excluir"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )
        ) : viewMode === "by_name" ? (
          byNameRows.length === 0 ? (
            <p className="muted" style={{ textAlign: "center", padding: 40 }}>
              Nenhum participante encontrado com os filtros atuais.
            </p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th style={{ width: 28 }} />
                  <th>Participante</th>
                  <th>Apps</th>
                  <th>Cobrado</th>
                  <th>Pago</th>
                  <th>Saldo devedor</th>
                  <th>Status</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {byNameRows.map((row) => {
                  const isOpen = Boolean(expandedNames[row.userId]);
                  const primaryOpenCharge = row.charges.find((c) => getRemainingCents(c) > 0) ?? row.charges[0];
                  return (
                    <Fragment key={row.userId}>
                      <tr>
                        <td>
                          <button
                            type="button"
                            className="more-btn"
                            onClick={() =>
                              setExpandedNames((prev) => ({ ...prev, [row.userId]: !isOpen }))
                            }
                            aria-label={`Expandir detalhes de ${row.name}`}
                          >
                            {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                          </button>
                        </td>
                        <td>
                          <div className="person">
                            <div className="person-avatar">
                              {row.name
                                .split(" ")
                                .map((n) => n[0])
                                .slice(0, 2)
                                .join("")}
                            </div>
                            <div>
                              <strong>{row.name}</strong>
                              <small>
                                {row.email}
                                {row.phone ? ` · ${row.phone}` : ""}
                              </small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="service-tags">
                            {row.appNames.map((a) => (
                              <span key={`${row.userId}-${a}`} style={{ borderColor: "#cbd5e1" }}>
                                {a}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td>
                          {row.charges.length > 0 ? (
                            <b>{brlFromCents(row.totalCents)}</b>
                          ) : (
                            <span className="muted">Est. {brlFromCents(row.estimatedUnbilledCents)}</span>
                          )}
                        </td>
                        <td>
                          <b className="positive">{brlFromCents(row.paidCents)}</b>
                          <small className="muted" style={{ display: "block" }}>
                            {row.pct}%
                          </small>
                        </td>
                        <td>
                          <b className={row.remainingCents > 0 ? "negative" : "positive"}>
                            {brlFromCents(row.remainingCents)}
                          </b>
                        </td>
                        <td>
                          <StatusPill status={row.status} />
                        </td>
                        <td>
                          {primaryOpenCharge ? (
                            <div className="row-actions">
                              <button
                                className="secondary-btn tiny-btn"
                                onClick={() => setSelectedPaymentId(primaryOpenCharge.id)}
                              >
                                <CircleDollarSign size={13} /> Parcelas
                              </button>
                              {getRemainingCents(primaryOpenCharge) > 0 && (
                                <button
                                  className="secondary-btn tiny-btn"
                                  onClick={() => handleWhatsAppReminder(primaryOpenCharge)}
                                >
                                  <MessageCircle size={13} /> WhatsApp
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="muted">Gere cobranças</span>
                          )}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="expanded-detail-row">
                          <td colSpan={8}>
                            <div className="expanded-panel">
                              {row.charges.length === 0 ? (
                                <p className="muted" style={{ margin: 0 }}>
                                  Participante possui {row.appNames.length} app(s) aprovado(s), mas ainda sem
                                  cobrança anual gerada. Clique em <b>Gerar cobranças</b> no topo.
                                </p>
                              ) : (
                                row.charges.map((c) => (
                                  <div className="expanded-item" key={c.id}>
                                    <div>
                                      <strong>Anuidade {c.reference_year}</strong> · Vence {formatDate(c.due_date)}
                                      <small className="muted" style={{ display: "block" }}>
                                        {c.items.map((i) => `${i.service_name} (${brlFromCents(i.base_cents)})`).join(" · ")}
                                      </small>
                                    </div>
                                    <div className="row-actions" style={{ alignItems: "center" }}>
                                      <span>
                                        Pago <b>{brlFromCents(getPaidCents(c))}</b> / {brlFromCents(c.total_cents)}
                                      </span>
                                      <StatusPill status={c.status} />
                                      <button
                                        className="secondary-btn tiny-btn"
                                        onClick={() => setSelectedPaymentId(c.id)}
                                      >
                                        Lançamentos ({c.payments.length})
                                      </button>
                                      {getRemainingCents(c) > 0 && (
                                        <button
                                          className="secondary-btn tiny-btn"
                                          onClick={() => setSelectedPixId(c.id)}
                                        >
                                          <QrCode size={12} /> PIX saldo
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )
        ) : byAppRows.length === 0 ? (
          <p className="muted" style={{ textAlign: "center", padding: 40 }}>
            Nenhum app encontrado com os filtros atuais.
          </p>
        ) : (
          <table>
            <thead>
              <tr>
                <th style={{ width: 28 }} />
                <th>App / Serviço</th>
                <th>Participantes</th>
                <th>Custo do plano</th>
                <th>Cobrado no app</th>
                <th>Recebido (est.)</th>
                <th>Pendente no app</th>
                <th>Adimplência</th>
              </tr>
            </thead>
            <tbody>
              {byAppRows.map((row) => {
                const isOpen = Boolean(expandedApps[row.service.id]);
                return (
                  <Fragment key={row.service.id}>
                    <tr>
                      <td>
                        <button
                          type="button"
                          className="more-btn"
                          onClick={() =>
                            setExpandedApps((prev) => ({ ...prev, [row.service.id]: !isOpen }))
                          }
                          aria-label={`Expandir participantes de ${row.service.name}`}
                        >
                          {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        </button>
                      </td>
                      <td>
                        <div className="person">
                          <div className="service-logo" style={{ background: row.service.color }}>
                            {row.service.name[0]}
                          </div>
                          <div>
                            <strong>{row.service.name}</strong>
                            <small>
                              {row.service.plan} · {brl(row.service.chargeValue)}/ano
                            </small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <b>{row.members.length}</b>
                        {row.pendingMembersCount > 0 && (
                          <small className="negative" style={{ display: "block" }}>
                            {row.pendingMembersCount} com pendência
                          </small>
                        )}
                      </td>
                      <td>{brl(row.service.annualValue)}</td>
                      <td>
                        <b>{brlFromCents(row.billedCents)}</b>
                      </td>
                      <td>
                        <b className="positive">{brlFromCents(row.paidCents)}</b>
                      </td>
                      <td>
                        <b className={row.remainingCents > 0 ? "negative" : "positive"}>
                          {brlFromCents(row.remainingCents)}
                        </b>
                      </td>
                      <td style={{ minWidth: 120 }}>
                        <div className="mini-pay-cell">
                          <b>{row.pct}%</b>
                          <div className="progress" style={{ marginTop: 5 }}>
                            <span
                              style={{
                                width: `${row.pct}%`,
                                background: row.pct === 100 ? "#16a36b" : row.service.color,
                              }}
                            />
                          </div>
                        </div>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="expanded-detail-row">
                        <td colSpan={8}>
                          <div className="expanded-panel">
                            {row.members.length === 0 ? (
                              <p className="muted" style={{ margin: 0 }}>
                                Nenhum participante aprovado em {row.service.name} ainda.
                              </p>
                            ) : (
                              row.members.map((m) => (
                                <div className="expanded-item" key={`${row.service.id}-${m.userId}`}>
                                  <div>
                                    <strong>{m.name}</strong>
                                    <small className="muted" style={{ display: "block" }}>
                                      {m.email}
                                      {m.phone ? ` · ${m.phone}` : ""}
                                    </small>
                                  </div>
                                  <div className="row-actions" style={{ alignItems: "center" }}>
                                    <span>
                                      Cota: <b>{brlFromCents(m.itemCents)}</b>
                                      {m.remainingPartCents > 0 && (
                                        <>
                                          {" · "}Restante:{" "}
                                          <b className="negative">{brlFromCents(m.remainingPartCents)}</b>
                                        </>
                                      )}
                                    </span>
                                    <StatusPill status={m.status} />
                                    {m.charge && (
                                      <button
                                        className="secondary-btn tiny-btn"
                                        onClick={() => setSelectedPaymentId(m.charge!.id)}
                                      >
                                        <CircleDollarSign size={12} /> Parcelas
                                      </button>
                                    )}
                                    {m.charge && getRemainingCents(m.charge) > 0 && (
                                      <button
                                        className="secondary-btn tiny-btn"
                                        onClick={() => handleWhatsAppReminder(m.charge!)}
                                      >
                                        <MessageCircle size={12} /> WhatsApp
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {selectedPix && (
        <PixQrModal
          title={`PIX de ${selectedPix.participant_name}`}
          subtitle={
            getPaidCents(selectedPix) > 0
              ? `Saldo restante da Anuidade ${selectedPix.reference_year} (já pago ${brlFromCents(getPaidCents(selectedPix))})`
              : `Anuidade ${selectedPix.reference_year} · ${selectedPix.items.map((i) => i.service_name).join(", ")}`
          }
          amount={getRemainingCents(selectedPix) / 100}
          txid={buildChargePixTxid(selectedPix)}
          description={`Anuidade ${selectedPix.reference_year}`}
          settings={settings}
          onClose={() => setSelectedPixId(null)}
        />
      )}

      {selectedPayment && (
        <PaymentModal
          charge={selectedPayment}
          onClose={() => setSelectedPaymentId(null)}
          onUpdated={reload}
        />
      )}
    </>
  );
}
