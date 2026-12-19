import { DEFAULT_SETTINGS } from "../data";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import type { AppSettings } from "../types";
import { ApiError } from "./client";
import { loadDemoState, saveDemoState } from "./demoStore";

export async function getAppSettings(): Promise<AppSettings> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("app_settings")
      .select("pix_key, pix_key_type, pix_receiver_name, pix_receiver_city, default_safety_margin_pct, reference_year")
      .eq("id", 1)
      .maybeSingle();

    if (error) throw new ApiError(500, error.message);
    if (!data) return { ...DEFAULT_SETTINGS };
    return {
      pix_key: data.pix_key ?? "",
      pix_key_type: data.pix_key_type ?? "aleatoria",
      pix_receiver_name: data.pix_receiver_name ?? DEFAULT_SETTINGS.pix_receiver_name,
      pix_receiver_city: data.pix_receiver_city ?? DEFAULT_SETTINGS.pix_receiver_city,
      default_safety_margin_pct: Number(data.default_safety_margin_pct ?? DEFAULT_SETTINGS.default_safety_margin_pct),
      reference_year: Number(data.reference_year ?? new Date().getFullYear()),
    };
  }

  return { ...loadDemoState().settings };
}

export async function updateAppSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  if (isSupabaseConfigured && supabase) {
    const current = await getAppSettings();
    const next: AppSettings = { ...current, ...patch };
    const { error } = await supabase.from("app_settings").upsert({
      id: 1,
      pix_key: next.pix_key.trim(),
      pix_key_type: next.pix_key_type,
      pix_receiver_name: next.pix_receiver_name.trim(),
      pix_receiver_city: next.pix_receiver_city.trim(),
      default_safety_margin_pct: next.default_safety_margin_pct,
      reference_year: next.reference_year,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new ApiError(400, error.message);
    return next;
  }

  const state = loadDemoState();
  state.settings = { ...state.settings, ...patch };
  saveDemoState(state);
  return { ...state.settings };
}
