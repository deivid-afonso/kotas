import type { AnnualCharge } from "./types";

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
  const today = new Date().toISOString().slice(0, 10);
  return charge.due_date < today;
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
