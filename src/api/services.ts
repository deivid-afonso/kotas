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
  group_number?: number;
  group_label?: string;
  is_open?: boolean;
}

function mapRow(row: ServiceRow, approvedCount: number): Service {
  const groupNumber = Math.max(1, Number(row.group_number ?? 1));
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
    groupNumber,
    groupLabel: (row.group_label ?? "").trim() || `Grupo ${groupNumber}`,
    isOpen: row.is_open !== undefined ? Boolean(row.is_open) : true,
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
    const groupNumber = Math.max(1, Math.round(input.groupNumber ?? 1));
    const groupLabel = (input.groupLabel ?? "").trim() || `Grupo ${groupNumber}`;
    const isOpen = input.isOpen !== undefined ? input.isOpen : true;

    const fullPayload = {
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
      group_number: groupNumber,
      group_label: groupLabel,
      is_open: isOpen,
    };

    const res = await supabase.from("services").insert(fullPayload).select("*").single();
    if (!res.error && res.data) {
      return mapRow(res.data as ServiceRow, 0);
    }

    if (res.error && (res.error.code === "42703" || res.error.message.includes("group_number"))) {
      if (groupNumber > 1) {
        throw new ApiError(
          400,
          "Rode o script SQL supabase/groups_and_manual_members.sql no Supabase para abrir múltiplos grupos.",
        );
      }
      const { group_number: _gn, group_label: _gl, is_open: _io, ...legacyPayload } = fullPayload;
      void _gn;
      void _gl;
      void _io;
      const fallback = await supabase.from("services").insert(legacyPayload).select("*").single();
      if (fallback.error || !fallback.data) {
        throw new ApiError(400, fallback.error?.message ?? "Erro ao criar serviço.");
      }
      return mapRow(fallback.data as ServiceRow, 0);
    }

    throw new ApiError(400, res.error?.message ?? "Erro ao criar serviço.");
  }

  const state = loadDemoState();
  const groupNumber = Math.max(1, Math.round(input.groupNumber ?? 1));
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
    groupNumber,
    groupLabel: (input.groupLabel ?? "").trim() || `Grupo ${groupNumber}`,
    isOpen: input.isOpen !== undefined ? input.isOpen : true,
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
    const basePayload: Record<string, unknown> = {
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
    };
    const fullPayload = { ...basePayload };
    if (input.groupLabel !== undefined) fullPayload.group_label = input.groupLabel.trim() || "Grupo 1";
    if (input.isOpen !== undefined) fullPayload.is_open = input.isOpen;

    let res = await supabase.from("services").update(fullPayload).eq("id", id).select("*").single();
    if (res.error && (res.error.code === "42703" || res.error.message.includes("group_label"))) {
      res = await supabase.from("services").update(basePayload).eq("id", id).select("*").single();
    }

    if (res.error || !res.data) throw new ApiError(400, res.error?.message ?? "Erro ao atualizar serviço.");
    const { count } = await supabase
      .from("service_requests")
      .select("id", { count: "exact", head: true })
      .eq("service_id", id)
      .eq("status", "aprovado");

    return mapRow(res.data as ServiceRow, count ?? 0);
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
    groupLabel: input.groupLabel !== undefined ? input.groupLabel.trim() || "Grupo 1" : state.services[idx].groupLabel,
    isOpen: input.isOpen !== undefined ? input.isOpen : state.services[idx].isOpen,
  };
  state.services[idx] = updated;
  saveDemoState(state);
  return { ...updated };
}

/**
 * Abre ou fecha manualmente um grupo de serviço para novas entradas.
 */
export async function toggleServiceOpen(id: number, isOpen: boolean): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from("services").update({ is_open: isOpen }).eq("id", id);
    if (error) {
      if (error.code === "42703" || error.message.includes("is_open")) {
        throw new ApiError(
          400,
          "Rode o script SQL supabase/groups_and_manual_members.sql no Supabase para abrir/fechar grupos.",
        );
      }
      throw new ApiError(400, error.message);
    }
    return;
  }

  const state = loadDemoState();
  const svc = state.services.find((s) => s.id === id);
  if (!svc) throw new ApiError(404, "Serviço não encontrado.");
  svc.isOpen = isOpen;
  saveDemoState(state);
}

/**
 * Abre um novo grupo (Grupo 2, Grupo 3...) clonando plano, valores e cor do grupo de origem.
 */
export async function cloneServiceGroup(source: Service, allServices: Service[]): Promise<Service> {
  const sameName = allServices.filter(
    (s) => s.name.trim().toLowerCase() === source.name.trim().toLowerCase(),
  );
  const maxNumber = sameName.reduce((max, s) => Math.max(max, s.groupNumber ?? 1), 1);
  const nextNumber = maxNumber + 1;

  return createService({
    name: source.name,
    plan: source.plan,
    annualValue: source.annualValue,
    safetyMarginPct: source.safetyMarginPct,
    chargeValue: source.chargeValue,
    seats: source.seats,
    contractedAt: source.contractedAt,
    renewsAt: source.renewsAt,
    color: source.color,
    notes: source.notes,
    groupNumber: nextNumber,
    groupLabel: `Grupo ${nextNumber}`,
    isOpen: true,
  });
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
