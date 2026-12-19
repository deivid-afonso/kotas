import { supabase, isSupabaseConfigured } from "../lib/supabase";
import type { RequestStatus, ServiceRequest } from "../types";
import { resolveMyProfileId } from "./auth";
import { ApiError } from "./client";
import { loadDemoState, saveDemoState } from "./demoStore";

export type { ServiceRequest };

interface RequestDecisionPatch {
  status: RequestStatus;
  is_exempt?: boolean;
  months_charged?: number;
  custom_charge_cents?: number | null;
}

export async function createRequest(serviceId: number, serviceName: string): Promise<ServiceRequest> {
  if (isSupabaseConfigured && supabase) {
    const userId = await resolveMyProfileId();
    if (!userId) throw new ApiError(401, "Faça login para solicitar participação.");

    const { data, error } = await supabase
      .from("service_requests")
      .upsert(
        {
          user_id: userId,
          service_id: serviceId,
          service_name: serviceName,
          status: "solicitado",
          is_exempt: false,
          months_charged: 12,
        },
        { onConflict: "user_id,service_id" },
      )
      .select("*")
      .single();

    if (error || !data) throw new ApiError(400, error?.message ?? "Erro ao enviar solicitação.");
    return data as ServiceRequest;
  }

  const state = loadDemoState();
  if (!state.currentUserId) throw new ApiError(401, "Faça login para solicitar participação.");
  const existing = state.requests.find(
    (r) => r.user_id === state.currentUserId && r.service_id === serviceId,
  );
  if (existing) {
    existing.status = "solicitado";
    existing.service_name = serviceName;
    saveDemoState(state);
    return { ...existing };
  }

  const user = state.users.find((u) => u.id === state.currentUserId);
  const created: ServiceRequest = {
    id: state.nextRequestId++,
    user_id: state.currentUserId,
    service_id: serviceId,
    service_name: serviceName,
    status: "solicitado",
    is_exempt: false,
    months_charged: 12,
    custom_charge_cents: null,
    created_at: new Date().toISOString(),
    user_name: user?.name,
    user_email: user?.email,
  };
  state.requests.unshift(created);
  saveDemoState(state);
  return { ...created };
}

export async function listMyRequests(): Promise<ServiceRequest[]> {
  if (isSupabaseConfigured && supabase) {
    const userId = await resolveMyProfileId();
    if (!userId) return [];

    const { data, error } = await supabase
      .from("service_requests")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (error) throw new ApiError(500, error.message);
    return (data ?? []) as ServiceRequest[];
  }

  const state = loadDemoState();
  if (!state.currentUserId) return [];
  return state.requests.filter((r) => r.user_id === state.currentUserId).map((r) => ({ ...r }));
}

export async function listAllRequests(): Promise<ServiceRequest[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("service_requests")
      .select("*, profiles(name, email)")
      .order("created_at", { ascending: false });

    if (error) throw new ApiError(500, error.message);
    return (data ?? []).map((row) => {
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      return {
        id: Number(row.id),
        user_id: row.user_id,
        service_id: Number(row.service_id),
        service_name: row.service_name,
        status: row.status,
        is_exempt: Boolean(row.is_exempt),
        months_charged: Number(row.months_charged ?? 12),
        custom_charge_cents: row.custom_charge_cents ?? null,
        created_at: row.created_at,
        decided_at: row.decided_at ?? null,
        user_name: profile?.name ?? "Participante",
        user_email: profile?.email ?? "",
      };
    });
  }

  const state = loadDemoState();
  return state.requests.map((r) => {
    const user = state.users.find((u) => u.id === r.user_id);
    return {
      ...r,
      user_name: user?.name ?? r.user_name ?? "Participante",
      user_email: user?.email ?? r.user_email ?? "",
    };
  });
}

export async function updateRequestStatus(
  id: number,
  statusOrPatch: "aprovado" | "recusado" | RequestDecisionPatch,
): Promise<void> {
  const patch: RequestDecisionPatch =
    typeof statusOrPatch === "string" ? { status: statusOrPatch } : statusOrPatch;

  if (isSupabaseConfigured && supabase) {
    const payload: Record<string, unknown> = {
      status: patch.status,
      decided_at: new Date().toISOString(),
    };
    if (typeof patch.is_exempt === "boolean") payload.is_exempt = patch.is_exempt;
    if (typeof patch.months_charged === "number") payload.months_charged = patch.months_charged;
    if (patch.custom_charge_cents !== undefined) payload.custom_charge_cents = patch.custom_charge_cents;

    const { error } = await supabase.from("service_requests").update(payload).eq("id", id);
    if (error) throw new ApiError(400, error.message);
    return;
  }

  const state = loadDemoState();
  const req = state.requests.find((r) => r.id === id);
  if (!req) throw new ApiError(404, "Solicitação não encontrada.");
  req.status = patch.status;
  req.decided_at = new Date().toISOString();
  if (typeof patch.is_exempt === "boolean") req.is_exempt = patch.is_exempt;
  if (typeof patch.months_charged === "number") req.months_charged = patch.months_charged;
  if (patch.custom_charge_cents !== undefined) req.custom_charge_cents = patch.custom_charge_cents;
  saveDemoState(state);
}

export interface AdminAssignInput {
  userId: string;
  serviceId: number;
  serviceName: string;
  monthsCharged?: number;
  isExempt?: boolean;
}

/**
 * Permite ao admin alocar manualmente qualquer participante (cadastrado ou manual)
 * diretamente como aprovado em um grupo específico (mesmo em grupos fechados).
 */
export async function adminAssignToGroup(input: AdminAssignInput): Promise<ServiceRequest> {
  const months = Math.max(1, Math.min(12, Math.round(input.monthsCharged ?? 12)));
  const isExempt = Boolean(input.isExempt);

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("service_requests")
      .upsert(
        {
          user_id: input.userId,
          service_id: input.serviceId,
          service_name: input.serviceName,
          status: "aprovado",
          is_exempt: isExempt,
          months_charged: months,
          decided_at: new Date().toISOString(),
        },
        { onConflict: "user_id,service_id" },
      )
      .select("*")
      .single();

    if (error || !data) {
      throw new ApiError(400, error?.message ?? "Erro ao alocar participante no grupo.");
    }
    return data as ServiceRequest;
  }

  const state = loadDemoState();
  const user = state.users.find((u) => u.id === input.userId);
  const existing = state.requests.find(
    (r) => r.user_id === input.userId && r.service_id === input.serviceId,
  );
  if (existing) {
    existing.status = "aprovado";
    existing.service_name = input.serviceName;
    existing.months_charged = months;
    existing.is_exempt = isExempt;
    existing.decided_at = new Date().toISOString();
    saveDemoState(state);
    return { ...existing };
  }

  const created: ServiceRequest = {
    id: state.nextRequestId++,
    user_id: input.userId,
    service_id: input.serviceId,
    service_name: input.serviceName,
    status: "aprovado",
    is_exempt: isExempt,
    months_charged: months,
    custom_charge_cents: null,
    created_at: new Date().toISOString(),
    decided_at: new Date().toISOString(),
    user_name: user?.name ?? "Participante",
    user_email: user?.email ?? "",
  };
  state.requests.unshift(created);
  saveDemoState(state);
  return { ...created };
}

/**
 * Move um participante de um grupo para outro (ex.: Netflix Grupo 1 -> Netflix Grupo 2).
 */
export async function adminMoveGroup(
  requestId: number,
  newServiceId: number,
  newServiceName: string,
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from("service_requests")
      .update({
        service_id: newServiceId,
        service_name: newServiceName,
        decided_at: new Date().toISOString(),
      })
      .eq("id", requestId);

    if (error) {
      if (error.code === "23505") {
        throw new ApiError(400, "Este participante já está alocado no grupo de destino.");
      }
      throw new ApiError(400, error.message);
    }
    return;
  }

  const state = loadDemoState();
  const req = state.requests.find((r) => r.id === requestId);
  if (!req) throw new ApiError(404, "Vínculo não encontrado.");
  const duplicate = state.requests.find(
    (r) => r.id !== requestId && r.user_id === req.user_id && r.service_id === newServiceId,
  );
  if (duplicate) {
    throw new ApiError(400, "Este participante já está alocado no grupo de destino.");
  }
  req.service_id = newServiceId;
  req.service_name = newServiceName;
  req.decided_at = new Date().toISOString();
  saveDemoState(state);
}

export async function cancelRequest(id: number): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from("service_requests").delete().eq("id", id);
    if (error) throw new ApiError(400, error.message);
    return;
  }

  const state = loadDemoState();
  state.requests = state.requests.filter((r) => r.id !== id);
  saveDemoState(state);
}
