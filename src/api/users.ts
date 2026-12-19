import { supabase, isSupabaseConfigured } from "../lib/supabase";
import type { UserProfile } from "../types";
import { ApiError } from "./client";
import { loadDemoState, saveDemoState } from "./demoStore";

export type RegisteredUser = UserProfile;

export async function listUsers(): Promise<RegisteredUser[]> {
  if (isSupabaseConfigured && supabase) {
    const full = await supabase
      .from("profiles")
      .select("id, name, email, phone, role, is_registered, created_at")
      .order("created_at", { ascending: false });

    if (!full.error) {
      return (full.data ?? []).map((u) => ({
        id: String(u.id),
        name: String(u.name),
        email: String(u.email ?? ""),
        phone: String(u.phone ?? ""),
        role: u.role === "admin" ? "admin" : "user",
        is_registered: u.is_registered !== undefined ? Boolean(u.is_registered) : true,
        created_at: u.created_at ? String(u.created_at) : undefined,
      }));
    }

    const fallback = await supabase
      .from("profiles")
      .select("id, name, email, phone, role, created_at")
      .order("created_at", { ascending: false });

    if (fallback.error) throw new ApiError(500, fallback.error.message);
    return (fallback.data ?? []).map((u) => ({
      id: String(u.id),
      name: String(u.name),
      email: String(u.email ?? ""),
      phone: String(u.phone ?? ""),
      role: u.role === "admin" ? "admin" : "user",
      is_registered: true,
      created_at: u.created_at ? String(u.created_at) : undefined,
    }));
  }

  return loadDemoState().users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    is_registered: u.is_registered ?? true,
    created_at: u.created_at,
  }));
}

export interface CreateManualParticipantInput {
  name: string;
  email?: string;
  phone?: string;
}

/**
 * Cria um participante manual (pré-plataforma / offline) sem exigir cadastro prévio.
 * Caso um e-mail seja informado e a pessoa crie conta no futuro, o perfil é vinculado automaticamente.
 */
export async function createManualParticipant(
  input: CreateManualParticipantInput,
): Promise<RegisteredUser> {
  const name = input.name.trim();
  const email = (input.email ?? "").trim().toLowerCase();
  const phone = (input.phone ?? "").trim();

  if (name.length < 2) {
    throw new ApiError(400, "Informe o nome do participante (mínimo 2 caracteres).");
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError(400, "Formato de e-mail inválido.");
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("profiles")
      .insert({
        name,
        email: email || null,
        phone,
        role: "user",
        is_registered: false,
      })
      .select("id, name, email, phone, role, is_registered, created_at")
      .single();

    if (error || !data) {
      if (error?.message.includes("is_registered") || error?.code === "42703" || error?.code === "23502") {
        throw new ApiError(
          400,
          "Rode o script SQL supabase/groups_and_manual_members.sql no Supabase para habilitar participantes manuais.",
        );
      }
      if (error?.code === "23505") {
        throw new ApiError(400, "Já existe um participante com este e-mail.");
      }
      throw new ApiError(400, error?.message ?? "Erro ao cadastrar participante manual.");
    }

    return {
      id: String(data.id),
      name: String(data.name),
      email: String(data.email ?? ""),
      phone: String(data.phone ?? ""),
      role: data.role === "admin" ? "admin" : "user",
      is_registered: false,
      created_at: data.created_at ? String(data.created_at) : undefined,
    };
  }

  const state = loadDemoState();
  if (email && state.users.some((u) => u.email.toLowerCase() === email)) {
    throw new ApiError(400, "Já existe um participante com este e-mail.");
  }
  const created = {
    id: `manual-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    name,
    email,
    phone,
    password: "",
    role: "user" as const,
    is_registered: false,
    created_at: new Date().toISOString(),
  };
  state.users.unshift(created);
  saveDemoState(state);
  return {
    id: created.id,
    name: created.name,
    email: created.email,
    phone: created.phone,
    role: created.role,
    is_registered: false,
    created_at: created.created_at,
  };
}
