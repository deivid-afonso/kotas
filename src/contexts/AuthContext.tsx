import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import * as authApi from "../api/auth";
import type { AuthUser } from "../api/auth";
import { ApiError } from "../api/client";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

export type Role = "admin" | "user";
export type User = AuthUser;

interface AuthState {
  user: User | null;
  loading: boolean;
  passwordRecovery: boolean;
  login: (email: string, password: string) => Promise<string | null>;
  register: (name: string, email: string, password: string, phone?: string) => Promise<string | null>;
  requestPasswordReset: (email: string) => Promise<string | null>;
  updatePassword: (newPassword: string) => Promise<string | null>;
  clearPasswordRecovery: () => void;
  logout: () => Promise<void>;
  isAdmin: boolean;
  isSupabaseMode: boolean;
}

const AuthContext = createContext<AuthState | null>(null);

function hasRecoveryHash(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.hash.includes("type=recovery");
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [passwordRecovery, setPasswordRecovery] = useState<boolean>(() => hasRecoveryHash());

  useEffect(() => {
    let cancelled = false;
    authApi
      .me()
      .then((u) => {
        if (!cancelled) setUser(u);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    if (isSupabaseConfigured && supabase) {
      const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === "PASSWORD_RECOVERY") {
          if (!cancelled) setPasswordRecovery(true);
        }
        if (!session) {
          if (!cancelled) setUser(null);
          return;
        }
        authApi.me().then((u) => {
          if (!cancelled) setUser(u);
        });
      });
      return () => {
        cancelled = true;
        sub.subscription.unsubscribe();
      };
    }

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<string | null> => {
    try {
      const u = await authApi.login(email, password);
      setUser(u);
      return null;
    } catch (err) {
      return err instanceof ApiError ? err.message : "Erro ao fazer login.";
    }
  }, []);

  const register = useCallback(
    async (name: string, email: string, password: string, phone = ""): Promise<string | null> => {
      try {
        const u = await authApi.register(name, email, password, phone);
        setUser(u);
        return null;
      } catch (err) {
        return err instanceof ApiError ? err.message : "Erro ao cadastrar.";
      }
    },
    [],
  );

  const requestPasswordReset = useCallback(async (email: string): Promise<string | null> => {
    try {
      await authApi.requestPasswordReset(email);
      return null;
    } catch (err) {
      return err instanceof ApiError ? err.message : "Erro ao enviar e-mail de recuperação.";
    }
  }, []);

  const updatePassword = useCallback(async (newPassword: string): Promise<string | null> => {
    try {
      await authApi.updatePassword(newPassword);
      setPasswordRecovery(false);
      if (typeof window !== "undefined" && window.location.hash) {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }
      const refreshed = await authApi.me();
      setUser(refreshed);
      return null;
    } catch (err) {
      return err instanceof ApiError ? err.message : "Erro ao atualizar senha.";
    }
  }, []);

  const clearPasswordRecovery = useCallback(() => {
    setPasswordRecovery(false);
    if (typeof window !== "undefined" && window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }, []);

  const logout = useCallback(async () => {
    await authApi.logout();
    setPasswordRecovery(false);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      passwordRecovery,
      login,
      register,
      requestPasswordReset,
      updatePassword,
      clearPasswordRecovery,
      logout,
      isAdmin: user?.role === "admin",
      isSupabaseMode: isSupabaseConfigured,
    }),
    [
      user,
      loading,
      passwordRecovery,
      login,
      register,
      requestPasswordReset,
      updatePassword,
      clearPasswordRecovery,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
