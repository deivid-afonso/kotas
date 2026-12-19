import { supabase, isSupabaseConfigured } from "../lib/supabase";
import type { UserProfile } from "../types";
import { ApiError } from "./client";
import { loadDemoState, saveDemoState } from "./demoStore";

export type AuthUser = UserProfile;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function resolveMyProfileId(): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return loadDemoState().currentUserId;
  const { data: sessionData } = await supabase.auth.getSession();
  const authUid = sessionData.session?.user?.id;
  if (!authUid) return null;

  const byAuth = await supabase
    .from("profiles")
    .select("id")
    .eq("auth_user_id", authUid)
    .maybeSingle();
  if (!byAuth.error && byAuth.data?.id) {
    return String(byAuth.data.id);
  }

  const byId = await supabase
    .from("profiles")
    .select("id")
    .eq("id", authUid)
    .maybeSingle();
  if (!byId.error && byId.data?.id) {
    return String(byId.data.id);
  }
  return authUid;
}

async function fetchSupabaseProfile(userId: string): Promise<AuthUser | null> {
  if (!supabase) return null;
  const byAuth = await supabase
    .from("profiles")
    .select("id, name, email, phone, role, is_registered, created_at")
    .eq("auth_user_id", userId)
    .maybeSingle();

  let data: Record<string, unknown> | null = !byAuth.error ? (byAuth.data as Record<string, unknown> | null) : null;

  if (!data) {
    const byId = await supabase
      .from("profiles")
      .select("id, name, email, phone, role, created_at")
      .eq("id", userId)
      .maybeSingle();
    if (byId.error) {
      console.error("[Assina] Erro ao ler public.profiles:", byId.error.message);
      return null;
    }
    data = byId.data as Record<string, unknown> | null;
  }

  if (!data) return null;
  return {
    id: String(data.id),
    name: String(data.name),
    email: String(data.email ?? ""),
    phone: String(data.phone ?? ""),
    role: data.role === "admin" ? "admin" : "user",
    is_registered: data.is_registered !== undefined ? Boolean(data.is_registered) : true,
    created_at: data.created_at ? String(data.created_at) : undefined,
  };
}

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) return "E-mail ou senha incorretos.";
  if (lower.includes("email not confirmed")) {
    return "Confirme seu e-mail antes de entrar (ou desative a confirmação de e-mail no Supabase Auth).";
  }
  if (lower.includes("user already registered")) return "Este e-mail já está cadastrado.";
  if (lower.includes("password should be at least")) return "Senha deve ter pelo menos 6 caracteres.";
  if (lower.includes("rate limit") || lower.includes("for security purposes")) {
    return "Aguarde alguns segundos antes de solicitar outro e-mail de recuperação.";
  }
  if (lower.includes("new password should be different")) {
    return "A nova senha precisa ser diferente da senha atual.";
  }
  return message;
}

export async function login(email: string, password: string): Promise<AuthUser> {
  const trimmed = email.trim().toLowerCase();
  if (!trimmed) throw new ApiError(400, "Informe seu e-mail.");
  if (!EMAIL_RE.test(trimmed)) throw new ApiError(400, "Formato de e-mail inválido.");
  if (!password) throw new ApiError(400, "Informe sua senha.");

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({ email: trimmed, password });
    if (error || !data.user) {
      throw new ApiError(401, translateAuthError(error?.message ?? "E-mail ou senha incorretos."));
    }
    const profile = await fetchSupabaseProfile(data.user.id);
    if (profile) return profile;
    return {
      id: data.user.id,
      name: String(data.user.user_metadata?.name ?? trimmed.split("@")[0]),
      email: data.user.email ?? trimmed,
      role: "user",
    };
  }

  const state = loadDemoState();
  const found = state.users.find((u) => u.email.toLowerCase() === trimmed);
  if (!found || found.password !== password) {
    throw new ApiError(401, "E-mail ou senha incorretos.");
  }
  state.currentUserId = found.id;
  saveDemoState(state);
  return {
    id: found.id,
    name: found.name,
    email: found.email,
    phone: found.phone,
    role: found.role,
    created_at: found.created_at,
  };
}

export async function register(
  name: string,
  email: string,
  password: string,
  phone = "",
): Promise<AuthUser> {
  const trimmedName = name.trim();
  const trimmedEmail = email.trim().toLowerCase();
  if (!trimmedName) throw new ApiError(400, "Informe seu nome completo.");
  if (trimmedName.length < 3) throw new ApiError(400, "Nome deve ter pelo menos 3 caracteres.");
  if (!trimmedEmail) throw new ApiError(400, "Informe seu e-mail.");
  if (!EMAIL_RE.test(trimmedEmail)) throw new ApiError(400, "Formato de e-mail inválido.");
  if (!password) throw new ApiError(400, "Crie uma senha.");
  if (password.length < 6) throw new ApiError(400, "Senha deve ter pelo menos 6 caracteres.");

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.signUp({
      email: trimmedEmail,
      password,
      options: { data: { name: trimmedName, phone: phone.trim() } },
    });
    if (error) {
      throw new ApiError(400, translateAuthError(error.message));
    }
    if (!data.user) {
      throw new ApiError(400, "Não foi possível criar a conta.");
    }
    if (!data.session) {
      throw new ApiError(
        202,
        "Conta criada! Verifique seu e-mail para confirmar o cadastro e depois faça login.",
      );
    }
    const profile = await fetchSupabaseProfile(data.user.id);
    if (profile) return profile;
    return {
      id: data.user.id,
      name: trimmedName,
      email: trimmedEmail,
      phone: phone.trim(),
      role: "user",
    };
  }

  const state = loadDemoState();
  if (state.users.some((u) => u.email.toLowerCase() === trimmedEmail)) {
    throw new ApiError(409, "Este e-mail já está cadastrado.");
  }
  const newUser = {
    id: `demo-user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: trimmedName,
    email: trimmedEmail,
    phone: phone.trim(),
    role: "user" as const,
    password,
    created_at: new Date().toISOString(),
  };
  state.users.push(newUser);
  state.currentUserId = newUser.id;
  saveDemoState(state);
  return {
    id: newUser.id,
    name: newUser.name,
    email: newUser.email,
    phone: newUser.phone,
    role: newUser.role,
    created_at: newUser.created_at,
  };
}

export async function me(): Promise<AuthUser | null> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user) return null;
    const profile = await fetchSupabaseProfile(user.id);
    if (profile) return profile;
    return {
      id: user.id,
      name: String(user.user_metadata?.name ?? user.email?.split("@")[0] ?? "Usuário"),
      email: user.email ?? "",
      role: "user",
    };
  }

  const state = loadDemoState();
  if (!state.currentUserId) return null;
  const found = state.users.find((u) => u.id === state.currentUserId);
  if (!found) return null;
  return {
    id: found.id,
    name: found.name,
    email: found.email,
    phone: found.phone,
    role: found.role,
    created_at: found.created_at,
  };
}

export async function logout(): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    await supabase.auth.signOut();
    return;
  }
  const state = loadDemoState();
  state.currentUserId = null;
  saveDemoState(state);
}

export async function requestPasswordReset(email: string): Promise<void> {
  const trimmed = email.trim().toLowerCase();
  if (!trimmed) throw new ApiError(400, "Informe seu e-mail.");
  if (!EMAIL_RE.test(trimmed)) throw new ApiError(400, "Formato de e-mail inválido.");

  if (isSupabaseConfigured && supabase) {
    const basePath = import.meta.env.BASE_URL || "/";
    const redirectTo = `${window.location.origin}${basePath}`;
    const { error } = await supabase.auth.resetPasswordForEmail(trimmed, { redirectTo });
    if (error) {
      throw new ApiError(400, translateAuthError(error.message));
    }
    return;
  }

  // Modo demonstração local: valida se existe conta local e simula envio
  const state = loadDemoState();
  const found = state.users.find((u) => u.email.toLowerCase() === trimmed);
  if (!found) {
    throw new ApiError(404, "Nenhuma conta encontrada com este e-mail.");
  }
}

export async function updatePassword(newPassword: string): Promise<void> {
  if (!newPassword) throw new ApiError(400, "Informe a nova senha.");
  if (newPassword.length < 6) throw new ApiError(400, "Senha deve ter pelo menos 6 caracteres.");

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      throw new ApiError(400, translateAuthError(error.message));
    }
    return;
  }

  const state = loadDemoState();
  const current = state.users.find((u) => u.id === state.currentUserId);
  if (current) {
    current.password = newPassword;
    saveDemoState(state);
  }
}
