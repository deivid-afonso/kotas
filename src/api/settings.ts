import { DEFAULT_SETTINGS } from "../data";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import type { AppSettings } from "../types";
import { ApiError } from "./client";
import { loadDemoState, saveDemoState } from "./demoStore";

export async function getAppSettings(): Promise<AppSettings> {
  if (isSupabaseConfigured && supabase) {
    const res = await supabase
      .from("app_settings")
      .select(
        "pix_key, pix_key_type, pix_receiver_name, pix_receiver_city, pix_link, default_safety_margin_pct, reference_year",
      )
      .eq("id", 1)
      .maybeSingle();

    const data = !res.error
      ? res.data
      : (
          await supabase
            .from("app_settings")
            .select(
              "pix_key, pix_key_type, pix_receiver_name, pix_receiver_city, default_safety_margin_pct, reference_year",
            )
            .eq("id", 1)
            .maybeSingle()
        ).data;

    if (!data) return { ...DEFAULT_SETTINGS };
    const row = data as Record<string, unknown>;
    return {
      pix_key: String(row.pix_key ?? ""),
      pix_key_type: (row.pix_key_type as AppSettings["pix_key_type"]) ?? "aleatoria",
      pix_receiver_name: String(row.pix_receiver_name ?? DEFAULT_SETTINGS.pix_receiver_name),
      pix_receiver_city: String(row.pix_receiver_city ?? DEFAULT_SETTINGS.pix_receiver_city),
      pix_link: String(row.pix_link ?? ""),
      default_safety_margin_pct: Number(
        row.default_safety_margin_pct ?? DEFAULT_SETTINGS.default_safety_margin_pct,
      ),
      reference_year: Number(row.reference_year ?? new Date().getFullYear()),
    };
  }

  return { ...DEFAULT_SETTINGS, ...loadDemoState().settings };
}

export async function updateAppSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  if (isSupabaseConfigured && supabase) {
    const current = await getAppSettings();
    const next: AppSettings = { ...current, ...patch };
    const fullPayload = {
      id: 1,
      pix_key: next.pix_key.trim(),
      pix_key_type: next.pix_key_type,
      pix_receiver_name: next.pix_receiver_name.trim(),
      pix_receiver_city: next.pix_receiver_city.trim(),
      pix_link: (next.pix_link ?? "").trim(),
      default_safety_margin_pct: next.default_safety_margin_pct,
      reference_year: next.reference_year,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from("app_settings").upsert(fullPayload);
    if (error) {
      if (error.message.includes("pix_link")) {
        const { pix_link: _ignored, ...withoutLink } = fullPayload;
        void _ignored;
        const { error: fallbackErr } = await supabase.from("app_settings").upsert(withoutLink);
        if (fallbackErr) throw new ApiError(400, fallbackErr.message);
        throw new ApiError(
          400,
          "Chave PIX salva, mas rode o SQL de atualização (alter table public.app_settings add column if not exists pix_link text not null default '';) no Supabase para salvar o Link PIX.",
        );
      }
      throw new ApiError(400, error.message);
    }
    return next;
  }

  const state = loadDemoState();
  state.settings = { ...DEFAULT_SETTINGS, ...state.settings, ...patch };
  saveDemoState(state);
  return { ...state.settings };
}
