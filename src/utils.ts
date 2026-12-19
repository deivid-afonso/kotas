import type { AnnualCharge, InstallmentItem, Service } from "./types";

export const DEFAULT_SAFETY_MARGIN_PCT = 44;

export const brl = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const brlFromCents = (cents: number) => brl(cents / 100);

export const toCents = (value: number) => Math.round(value * 100);

export const formatDate = (value: string) => {
  if (!value) return "—";
  const iso = value.includes("T") ? value : `${value}T12:00:00`;
  return new Date(iso).toLocaleDateString("pt-BR");
};

export function calcAnnualShare(
  annualValue: number,
  seats: number,
  safetyMarginPct = DEFAULT_SAFETY_MARGIN_PCT,
): number {
  if (!Number.isFinite(annualValue) || !Number.isFinite(seats) || seats <= 0 || annualValue <= 0) {
    return 0;
  }
  const margin = Number.isFinite(safetyMarginPct) && safetyMarginPct >= 0 ? safetyMarginPct : 0;
  const raw = (annualValue / seats) * (1 + margin / 100);
  return Math.round(raw * 100) / 100;
}

export function calcProportionalCents(annualChargeCents: number, monthsCharged: number): number {
  const clamped = Math.max(1, Math.min(12, Math.round(monthsCharged)));
  if (clamped === 12) return annualChargeCents;
  return Math.round((annualChargeCents * clamped) / 12);
}

export function getPaidCents(
  charge: Pick<AnnualCharge, "total_cents" | "paid_cents" | "status">,
): number {
  if (charge.status === "pago") return Math.max(charge.total_cents, charge.paid_cents || 0);
  return Math.max(0, charge.paid_cents || 0);
}

export function getRemainingCents(
  charge: Pick<AnnualCharge, "total_cents" | "paid_cents" | "status">,
): number {
  if (charge.status === "pago" || charge.status === "isento" || charge.status === "cancelado") {
    return 0;
  }
  return Math.max(0, charge.total_cents - getPaidCents(charge));
}

export function getPaymentProgressPct(
  charge: Pick<AnnualCharge, "total_cents" | "paid_cents" | "status">,
): number {
  if (charge.status === "pago" || charge.status === "isento") return 100;
  if (charge.total_cents <= 0) return 0;
  return Math.min(100, Math.round((getPaidCents(charge) / charge.total_cents) * 100));
}

export function getTodayLocalIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function defaultDueDateISO(daysFromNow = 10): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysFromNow);
  return getTodayLocalIso(dt);
}

export function buildChargePixTxid(
  charge: Pick<AnnualCharge, "id" | "reference_year" | "pix_txid" | "payments">,
): string {
  const base = charge.pix_txid || `ASSINA${charge.reference_year}C${charge.id}`;
  return `${base}P${charge.payments.length + 1}`.slice(0, 25);
}

export function isChargeOverdue(charge: Pick<AnnualCharge, "due_date" | "status">): boolean {
  if (
    charge.status === "pago" ||
    charge.status === "isento" ||
    charge.status === "cancelado"
  ) {
    return false;
  }
  if (charge.status === "vencido") return true;
  if (!charge.due_date) return false;
  return charge.due_date < getTodayLocalIso();
}

export function addMonthsToIsoDate(isoDate: string, monthsToAdd: number): string {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const targetMonthIndex = m - 1 + monthsToAdd;
  const targetYear = y + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDayOfMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  const clampedDay = Math.min(d, lastDayOfMonth);
  const mm = String(normalizedMonth + 1).padStart(2, "0");
  const dd = String(clampedDay).padStart(2, "0");
  return `${targetYear}-${mm}-${dd}`;
}

export function buildInstallmentSchedule(
  charge: Pick<AnnualCharge, "total_cents" | "paid_cents" | "status" | "due_date" | "installment_count">,
  todayIso = getTodayLocalIso(),
): InstallmentItem[] {
  if (charge.status === "isento" || charge.status === "cancelado") return [];
  const count = Math.max(1, Math.min(12, Math.round(charge.installment_count ?? 1)));
  if (count <= 1 || charge.total_cents <= 0) return [];

  const baseCents = Math.floor(charge.total_cents / count);
  const remainder = charge.total_cents - baseCents * count;
  let remainingPaid = getPaidCents(charge);

  const items: InstallmentItem[] = [];
  for (let i = 0; i < count; i++) {
    const amountCents = i === count - 1 ? baseCents + remainder : baseCents;
    const paidForThis = Math.min(amountCents, remainingPaid);
    remainingPaid = Math.max(0, remainingPaid - paidForThis);
    const remainingCents = Math.max(0, amountCents - paidForThis);
    const dueDate = addMonthsToIsoDate(charge.due_date, i);

    let status: InstallmentItem["status"];
    if (remainingCents === 0 || charge.status === "pago") {
      status = "pago";
    } else if (paidForThis > 0) {
      status = "parcial";
    } else if (dueDate && dueDate < todayIso) {
      status = "vencido";
    } else {
      status = "pendente";
    }

    items.push({
      number: i + 1,
      total: count,
      amount_cents: amountCents,
      paid_cents: paidForThis,
      remaining_cents: remainingCents,
      due_date: dueDate,
      status,
    });
  }

  return items;
}

export function buildServicePaymentTag(serviceId: number, serviceName: string): string {
  return `Pago: ${serviceName} [svc:${serviceId}]`;
}

export function isServicePaidInCharge(
  charge: Pick<AnnualCharge, "status" | "items" | "payments"> | undefined,
  serviceId: number,
  serviceName?: string,
): boolean {
  if (!charge) return false;
  const hasItem = charge.items.some((it) => it.service_id === serviceId);
  if (charge.status === "pago" && hasItem) return true;
  if (!charge.payments || charge.payments.length === 0) return false;

  const idToken = `[svc:${serviceId}]`;
  const normalizedName = serviceName?.trim().toLowerCase();
  return charge.payments.some((p) => {
    const note = (p.note ?? "").toLowerCase();
    if (note.includes("[svc:")) {
      return note.includes(idToken);
    }
    if (normalizedName && note.includes(`pago: ${normalizedName}`)) return true;
    return false;
  });
}

export function formatServiceDisplayName(
  service: Pick<Service, "name" | "groupNumber" | "groupLabel">,
  allServices: Pick<Service, "name">[],
): string {
  const normalizedName = service.name.trim().toLowerCase();
  const sameNameCount = allServices.filter(
    (s) => s.name.trim().toLowerCase() === normalizedName,
  ).length;
  const label = (service.groupLabel ?? "").trim();
  const isCustomLabel = Boolean(label && label.toLowerCase() !== "grupo 1");
  if (sameNameCount > 1 || isCustomLabel) {
    const suffix = label || `Grupo ${service.groupNumber ?? 1}`;
    return `${service.name} · ${suffix}`;
  }
  return service.name;
}

export function buildWhatsAppUrl(phone: string | undefined, message: string): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const full = digits.startsWith("55") && digits.length >= 12 ? digits : `55${digits}`;
  return `https://wa.me/${full}?text=${encodeURIComponent(message)}`;
}

export function formatTodayHeader(date = new Date()): string {
  return date
    .toLocaleDateString("pt-BR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    })
    .toUpperCase();
}
