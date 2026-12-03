export const DEFAULT_SAFETY_MARGIN_PCT = 20;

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
