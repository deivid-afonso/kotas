import { supabase, isSupabaseConfigured } from "../lib/supabase";
import type { AnnualCharge, AnnualChargeItem, ChargeStatus } from "../types";
import { calcProportionalCents, toCents } from "../utils";
import { ApiError } from "./client";
import { loadDemoState, saveDemoState } from "./demoStore";
import { listServices } from "./services";
import { listAllRequests } from "./requests";
import { listUsers } from "./users";

function buildTxId(referenceYear: number, userId: string): string {
  const cleanUser = userId.replace(/[^A-Za-z0-9]/g, "").slice(0, 10).toUpperCase();
  return `ASSINA${referenceYear}${cleanUser}`.slice(0, 25);
}

function mapSupabaseCharge(row: Record<string, unknown>): AnnualCharge {
  const rawItems = (row.annual_charge_items as Record<string, unknown>[] | undefined) ?? [];
  return {
    id: Number(row.id),
    user_id: String(row.user_id),
    participant_name: String(row.participant_name),
    reference_year: Number(row.reference_year),
    due_date: String(row.due_date),
    total_cents: Number(row.total_cents),
    status: row.status as ChargeStatus,
    pix_txid: String(row.pix_txid ?? ""),
    receipt_url: (row.receipt_url as string | null) ?? null,
    receipt_note: String(row.receipt_note ?? ""),
    paid_at: (row.paid_at as string | null) ?? null,
    created_at: String(row.created_at),
    items: rawItems.map((it) => ({
      id: Number(it.id),
      service_id: Number(it.service_id),
      service_name: String(it.service_name),
      base_cents: Number(it.base_cents),
      adjustment_cents: Number(it.adjustment_cents ?? 0),
      adjustment_reason: String(it.adjustment_reason ?? ""),
      months_charged: Number(it.months_charged ?? 12),
    })),
  };
}

export async function listMyCharges(): Promise<AnnualCharge[]> {
  if (isSupabaseConfigured && supabase) {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user?.id;
    if (!userId) return [];

    const { data, error } = await supabase
      .from("annual_charges")
      .select("*, annual_charge_items(*)")
      .eq("user_id", userId)
      .order("reference_year", { ascending: false });

    if (error) throw new ApiError(500, error.message);
    return (data ?? []).map((row) => mapSupabaseCharge(row as Record<string, unknown>));
  }

  const state = loadDemoState();
  if (!state.currentUserId) return [];
  return state.charges
    .filter((c) => c.user_id === state.currentUserId)
    .map((c) => ({ ...c, items: c.items.map((i) => ({ ...i })) }));
}

export async function listAllCharges(): Promise<AnnualCharge[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("annual_charges")
      .select("*, annual_charge_items(*)")
      .order("created_at", { ascending: false });

    if (error) throw new ApiError(500, error.message);
    return (data ?? []).map((row) => mapSupabaseCharge(row as Record<string, unknown>));
  }

  const state = loadDemoState();
  return state.charges.map((c) => ({ ...c, items: c.items.map((i) => ({ ...i })) }));
}

export interface GenerateChargesResult {
  created: number;
  updated: number;
  skippedPaid: number;
}

/**
 * Consolida todos os serviços aprovados por amigo em 1 cobrança anual PIX para o ano de referência.
 * Respeita isenção (R$ 0) e cobrança proporcional (1..12 meses).
 */
export async function generateAnnualCharges(
  referenceYear: number,
  dueDate: string,
): Promise<GenerateChargesResult> {
  const [services, requests, users, existingCharges] = await Promise.all([
    listServices(),
    listAllRequests(),
    listUsers(),
    listAllCharges(),
  ]);

  const serviceById = new Map(services.map((s) => [s.id, s]));
  const userById = new Map(users.map((u) => [u.id, u]));
  const approvedByUser = new Map<string, typeof requests>();

  for (const r of requests) {
    if (r.status !== "aprovado") continue;
    const list = approvedByUser.get(r.user_id) ?? [];
    list.push(r);
    approvedByUser.set(r.user_id, list);
  }

  let created = 0;
  let updated = 0;
  let skippedPaid = 0;

  for (const [userId, userReqs] of approvedByUser.entries()) {
    const existing = existingCharges.find(
      (c) => c.user_id === userId && c.reference_year === referenceYear,
    );
    if (existing && (existing.status === "pago" || existing.status === "aguardando_confirmacao")) {
      skippedPaid++;
      continue;
    }

    const items: AnnualChargeItem[] = [];
    for (const req of userReqs) {
      const svc = serviceById.get(req.service_id);
      if (!svc) continue;
      const fullCents = req.custom_charge_cents ?? toCents(svc.chargeValue);
      const months = Math.max(1, Math.min(12, req.months_charged || 12));
      const baseCents = req.is_exempt ? 0 : calcProportionalCents(fullCents, months);
      const reason = req.is_exempt
        ? "Isento (dono/cortesia)"
        : months < 12
          ? `Proporcional (${months}/12 meses)`
          : "";
      items.push({
        service_id: svc.id,
        service_name: svc.name,
        base_cents: baseCents,
        adjustment_cents: 0,
        adjustment_reason: reason,
        months_charged: months,
      });
    }

    if (items.length === 0) continue;
    const totalCents = items.reduce((sum, it) => sum + it.base_cents + it.adjustment_cents, 0);
    const status: ChargeStatus = totalCents === 0 ? "isento" : "pendente";
    const participantName = userById.get(userId)?.name ?? userReqs[0]?.user_name ?? "Participante";
    const pixTxid = buildTxId(referenceYear, userId);

    if (isSupabaseConfigured && supabase) {
      if (existing) {
        const { error: updErr } = await supabase
          .from("annual_charges")
          .update({
            participant_name: participantName,
            due_date: dueDate,
            total_cents: totalCents,
            status,
            pix_txid: pixTxid,
          })
          .eq("id", existing.id);
        if (updErr) throw new ApiError(400, updErr.message);

        await supabase.from("annual_charge_items").delete().eq("charge_id", existing.id);
        const { error: itemErr } = await supabase.from("annual_charge_items").insert(
          items.map((it) => ({ ...it, charge_id: existing.id })),
        );
        if (itemErr) throw new ApiError(400, itemErr.message);
        updated++;
      } else {
        const { data: inserted, error: insErr } = await supabase
          .from("annual_charges")
          .insert({
            user_id: userId,
            participant_name: participantName,
            reference_year: referenceYear,
            due_date: dueDate,
            total_cents: totalCents,
            status,
            pix_txid: pixTxid,
          })
          .select("id")
          .single();
        if (insErr || !inserted) throw new ApiError(400, insErr?.message ?? "Erro ao gerar cobrança.");

        const { error: itemErr } = await supabase.from("annual_charge_items").insert(
          items.map((it) => ({ ...it, charge_id: inserted.id })),
        );
        if (itemErr) throw new ApiError(400, itemErr.message);
        created++;
      }
    } else {
      const state = loadDemoState();
      const idx = state.charges.findIndex(
        (c) => c.user_id === userId && c.reference_year === referenceYear,
      );
      if (idx >= 0) {
        state.charges[idx] = {
          ...state.charges[idx],
          participant_name: participantName,
          due_date: dueDate,
          total_cents: totalCents,
          status,
          pix_txid: pixTxid,
          items,
        };
        updated++;
      } else {
        state.charges.unshift({
          id: state.nextChargeId++,
          user_id: userId,
          participant_name: participantName,
          reference_year: referenceYear,
          due_date: dueDate,
          total_cents: totalCents,
          status,
          pix_txid: pixTxid,
          receipt_url: null,
          receipt_note: "",
          paid_at: null,
          created_at: new Date().toISOString(),
          items,
        });
        created++;
      }
      saveDemoState(state);
    }
  }

  return { created, updated, skippedPaid };
}

export async function updateChargeStatus(id: number, status: ChargeStatus): Promise<void> {
  const paidAt = status === "pago" ? new Date().toISOString() : null;

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from("annual_charges")
      .update({ status, paid_at: paidAt })
      .eq("id", id);
    if (error) throw new ApiError(400, error.message);
    return;
  }

  const state = loadDemoState();
  const charge = state.charges.find((c) => c.id === id);
  if (!charge) throw new ApiError(404, "Cobrança não encontrada.");
  charge.status = status;
  charge.paid_at = paidAt;
  saveDemoState(state);
}

export async function submitPaymentProof(
  chargeId: number,
  note: string,
  file?: File | null,
): Promise<{ receipt_url: string | null }> {
  let receiptPath: string | null = null;

  if (isSupabaseConfigured && supabase) {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user?.id;
    if (!userId) throw new ApiError(401, "Sessão expirada.");

    if (file) {
      const safeExt = file.name.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "") || "png";
      const path = `${userId}/charge-${chargeId}-${Date.now()}.${safeExt}`;
      const { error: upErr } = await supabase.storage.from("receipts").upload(path, file, {
        upsert: true,
      });
      if (upErr) throw new ApiError(400, `Falha no envio do comprovante: ${upErr.message}`);
      receiptPath = path;
    }

    const updatePayload: Record<string, unknown> = {
      status: "aguardando_confirmacao",
      receipt_note: note.trim(),
    };
    if (receiptPath) updatePayload.receipt_url = receiptPath;

    const { error } = await supabase
      .from("annual_charges")
      .update(updatePayload)
      .eq("id", chargeId);

    if (error) throw new ApiError(400, error.message);
    return { receipt_url: receiptPath };
  }

  const state = loadDemoState();
  const charge = state.charges.find((c) => c.id === chargeId);
  if (!charge) throw new ApiError(404, "Cobrança não encontrada.");
  if (file) {
    receiptPath = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => resolve("");
      reader.readAsDataURL(file);
    });
    if (receiptPath) charge.receipt_url = receiptPath;
  }
  charge.status = "aguardando_confirmacao";
  charge.receipt_note = note.trim();
  saveDemoState(state);
  return { receipt_url: charge.receipt_url };
}

export async function getReceiptSignedUrl(receiptUrl: string): Promise<string> {
  if (!receiptUrl) return "";
  if (receiptUrl.startsWith("data:") || receiptUrl.startsWith("http")) return receiptUrl;

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.storage
      .from("receipts")
      .createSignedUrl(receiptUrl, 300);
    if (error || !data?.signedUrl) {
      throw new ApiError(400, error?.message ?? "Não foi possível abrir o comprovante.");
    }
    return data.signedUrl;
  }
  return receiptUrl;
}

export async function deleteCharge(id: number): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from("annual_charges").delete().eq("id", id);
    if (error) throw new ApiError(400, error.message);
    return;
  }

  const state = loadDemoState();
  state.charges = state.charges.filter((c) => c.id !== id);
  saveDemoState(state);
}
