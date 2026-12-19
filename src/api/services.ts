import { DEFAULT_SERVICES } from "../data";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import type { Service, ServiceInput } from "../types";
import { DEFAULT_SAFETY_MARGIN_PCT, toCents } from "../utils";
import { ApiError } from "./client";
import { loadDemoState, saveDemoState } from "./demoStore";

interface ServiceRow {
  id: number;
  name: string;
  plan: string;
  annual_value_cents: number;
  safety_margin_pct: number;
  charge_value_cents: number;
  seats: number;
  contracted_at: string;
  renews_at: string;
  color: string;
  notes: string;
  active: boolean;
}

function mapRow(row: ServiceRow, approvedCount: number): Service {
  return {
    id: Number(row.id),
    name: row.name,
    plan: row.plan,
    annualValue: Number(row.annual_value_cents) / 100,
    safetyMarginPct: Number(row.safety_margin_pct ?? DEFAULT_SAFETY_MARGIN_PCT),
    chargeValue: Number(row.charge_value_cents) / 100,
    seats: Number(row.seats),
    participants: approvedCount,
    contractedAt: row.contracted_at,
    renewsAt: row.renews_at,
    color: row.color || "#4f46e5",
    notes: row.notes || "",
    active: row.active ?? true,
  };
}

export async function listPublicServices(): Promise<Service[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("services")
      .select("*")
      .eq("active", true)
      .order("id", { ascending: true });

    if (!error && Array.isArray(data) && data.length > 0) {
      return (data as ServiceRow[]).map((row) => mapRow(row, 0));
    }
    return DEFAULT_SERVICES.map((s) => ({ ...s }));
  }

  return loadDemoState().services.map((s) => ({ ...s }));
}

export async function listServices(): Promise<Service[]> {
  if (isSupabaseConfigured && supabase) {
    const [{ data: svcRows, error: svcErr }, { data: reqRows, error: reqErr }] = await Promise.all([
      supabase.from("services").select("*").order("id", { ascending: true }),
      supabase.from("service_requests").select("service_id").eq("status", "aprovado"),
    ]);

    if (svcErr) throw new ApiError(500, svcErr.message);
    if (reqErr) throw new ApiError(500, reqErr.message);

    const counts = new Map<number, number>();
    for (const r of reqRows ?? []) {
      const sid = Number(r.service_id);
      counts.set(sid, (counts.get(sid) ?? 0) + 1);
    }

    return (svcRows as ServiceRow[] ?? []).map((row) => mapRow(row, counts.get(Number(row.id)) ?? 0));
  }

  const state = loadDemoState();
  const counts = new Map<number, number>();
  for (const r of state.requests) {
    if (r.status === "aprovado") {
      counts.set(r.service_id, (counts.get(r.service_id) ?? 0) + 1);
    }
  }
  return state.services.map((s) => ({ ...s, participants: counts.get(s.id) ?? 0 }));
}

export async function createService(input: ServiceInput): Promise<Service> {
  if (!input.name.trim()) throw new ApiError(400, "Informe o nome do serviço.");
  if (!input.plan.trim()) throw new ApiError(400, "Informe o plano contratado.");
  if (input.annualValue < 0 || input.chargeValue < 0 || input.seats <= 0) {
    throw new ApiError(400, "Valores e divisor devem ser positivos.");
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("services")
      .insert({
        name: input.name.trim(),
        plan: input.plan.trim(),
        annual_value_cents: toCents(input.annualValue),
        safety_margin_pct: input.safetyMarginPct,
        charge_value_cents: toCents(input.chargeValue),
        seats: input.seats,
        contracted_at: input.contractedAt,
        renews_at: input.renewsAt,
        color: input.color,
        notes: input.notes.trim(),
        active: true,
      })
      .select("*")
      .single();

    if (error || !data) throw new ApiError(400, error?.message ?? "Erro ao criar serviço.");
    return mapRow(data as ServiceRow, 0);
  }

  const state = loadDemoState();
  const created: Service = {
    id: state.nextServiceId++,
    name: input.name.trim(),
    plan: input.plan.trim(),
    annualValue: input.annualValue,
    safetyMarginPct: input.safetyMarginPct,
    chargeValue: input.chargeValue,
    seats: input.seats,
    participants: 0,
    contractedAt: input.contractedAt,
    renewsAt: input.renewsAt,
    color: input.color,
    notes: input.notes.trim(),
    active: true,
  };
  state.services.push(created);
  saveDemoState(state);
  return { ...created };
}

export async function updateService(id: number, input: ServiceInput): Promise<Service> {
  if (!input.name.trim()) throw new ApiError(400, "Informe o nome do serviço.");
  if (!input.plan.trim()) throw new ApiError(400, "Informe o plano contratado.");
  if (input.annualValue < 0 || input.chargeValue < 0 || input.seats <= 0) {
    throw new ApiError(400, "Valores e divisor devem ser positivos.");
  }
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("services")
      .update({
        name: input.name.trim(),
        plan: input.plan.trim(),
        annual_value_cents: toCents(input.annualValue),
        safety_margin_pct: input.safetyMarginPct,
        charge_value_cents: toCents(input.chargeValue),
        seats: input.seats,
        contracted_at: input.contractedAt,
        renews_at: input.renewsAt,
        color: input.color,
        notes: input.notes.trim(),
      })
      .eq("id", id)
      .select("*")
      .single();

    if (error || !data) throw new ApiError(400, error?.message ?? "Erro ao atualizar serviço.");
    const { count } = await supabase
      .from("service_requests")
      .select("id", { count: "exact", head: true })
      .eq("service_id", id)
      .eq("status", "aprovado");

    return mapRow(data as ServiceRow, count ?? 0);
  }

  const state = loadDemoState();
  const idx = state.services.findIndex((s) => s.id === id);
  if (idx < 0) throw new ApiError(404, "Serviço não encontrado.");
  const count = state.requests.filter((r) => r.service_id === id && r.status === "aprovado").length;
  const updated: Service = {
    ...state.services[idx],
    name: input.name.trim(),
    plan: input.plan.trim(),
    annualValue: input.annualValue,
    safetyMarginPct: input.safetyMarginPct,
    chargeValue: input.chargeValue,
    seats: input.seats,
    participants: count,
    contractedAt: input.contractedAt,
    renewsAt: input.renewsAt,
    color: input.color,
    notes: input.notes.trim(),
  };
  state.services[idx] = updated;
  saveDemoState(state);
  return { ...updated };
}

export async function deleteService(id: number): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from("services").delete().eq("id", id);
    if (error) throw new ApiError(400, error.message);
    return;
  }

  const state = loadDemoState();
  state.services = state.services.filter((s) => s.id !== id);
  state.requests = state.requests.filter((r) => r.service_id !== id);
  saveDemoState(state);
}
