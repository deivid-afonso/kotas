import { supabase, isSupabaseConfigured } from "../lib/supabase";
import type { RequestStatus, ServiceRequest } from "../types";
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
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user?.id;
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
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user?.id;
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
