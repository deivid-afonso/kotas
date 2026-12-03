import { supabase, isSupabaseConfigured } from "../lib/supabase";
import type { UserProfile } from "../types";
import { ApiError } from "./client";
import { loadDemoState } from "./demoStore";

export type RegisteredUser = UserProfile;

export async function listUsers(): Promise<RegisteredUser[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, name, email, phone, role, created_at")
      .order("created_at", { ascending: false });

    if (error) throw new ApiError(500, error.message);
    return (data ?? []).map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone ?? "",
      role: u.role === "admin" ? "admin" : "user",
      created_at: u.created_at,
    }));
  }

  return loadDemoState().users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    created_at: u.created_at,
  }));
}
