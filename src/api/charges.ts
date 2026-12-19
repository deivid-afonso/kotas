import { supabase, isSupabaseConfigured } from "../lib/supabase";
import type {
  AnnualCharge,
  AnnualChargeItem,
  ChargePayment,
  ChargeStatus,
  PaymentMethod,
} from "../types";
import { calcProportionalCents, getRemainingCents, toCents } from "../utils";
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
  const rawPayments = (row.charge_payments as Record<string, unknown>[] | undefined) ?? [];
  const totalCents = Number(row.total_cents ?? 0);
  const status = row.status as ChargeStatus;
  const payments: ChargePayment[] = rawPayments
    .map((p) => ({
      id: Number(p.id),
      charge_id: Number(p.charge_id),
      amount_cents: Number(p.amount_cents),
      method: (p.method as PaymentMethod) ?? "pix",
      paid_at: String(p.paid_at ?? p.created_at ?? ""),
      note: String(p.note ?? ""),
      receipt_url: (p.receipt_url as string | null) ?? null,
      recorded_by: (p.recorded_by as string | null) ?? null,
      created_at: String(p.created_at ?? ""),
    }))
    .sort((a, b) => new Date(b.paid_at).getTime() - new Date(a.paid_at).getTime());

  const computedPaidFromLedger = payments.reduce((sum, p) => sum + p.amount_cents, 0);
  const rawPaid =
    row.paid_cents !== undefined && row.paid_cents !== null
      ? Number(row.paid_cents)
      : status === "pago"
        ? totalCents
        : computedPaidFromLedger;

  return {
    id: Number(row.id),
    user_id: String(row.user_id),
    participant_name: String(row.participant_name),
    reference_year: Number(row.reference_year),
    due_date: String(row.due_date),
    total_cents: totalCents,
    paid_cents: Math.max(rawPaid, computedPaidFromLedger),
    installment_count: Math.max(1, Math.min(12, Number(row.installment_count ?? 1))),
    status,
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
    payments,
  };
}

function cloneDemoCharge(c: AnnualCharge): AnnualCharge {
  return {
    ...c,
    paid_cents: c.paid_cents ?? (c.status === "pago" ? c.total_cents : 0),
    installment_count: Math.max(1, Math.min(12, c.installment_count ?? 1)),
    items: c.items.map((i) => ({ ...i })),
    payments: (c.payments ?? []).map((p) => ({ ...p })),
  };
}

function computeStatusFromPaid(
  totalCents: number,
  paidCents: number,
  dueDate: string,
): { status: ChargeStatus; paidAt: string | null } {
  if (totalCents === 0) return { status: "isento", paidAt: null };
  if (paidCents >= totalCents) {
    return { status: "pago", paidAt: new Date().toISOString() };
  }
  if (paidCents > 0) {
    return { status: "parcial", paidAt: null };
  }
  const today = new Date().toISOString().slice(0, 10);
  return { status: dueDate && dueDate < today ? "vencido" : "pendente", paidAt: null };
}

export async function listMyCharges(): Promise<AnnualCharge[]> {
  if (isSupabaseConfigured && supabase) {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user?.id;
    if (!userId) return [];

    const fullRes = await supabase
      .from("annual_charges")
      .select("*, annual_charge_items(*), charge_payments(*)")
      .eq("user_id", userId)
      .order("reference_year", { ascending: false });

    if (!fullRes.error) {
      return (fullRes.data ?? []).map((row) => mapSupabaseCharge(row as Record<string, unknown>));
    }

    // Fallback retrocompatível caso a migração de charge_payments ainda não tenha sido rodada
    const fallbackRes = await supabase
      .from("annual_charges")
      .select("*, annual_charge_items(*)")
      .eq("user_id", userId)
      .order("reference_year", { ascending: false });

    if (fallbackRes.error) throw new ApiError(500, fallbackRes.error.message);
    return (fallbackRes.data ?? []).map((row) => mapSupabaseCharge(row as Record<string, unknown>));
  }

  const state = loadDemoState();
  if (!state.currentUserId) return [];
  return state.charges.filter((c) => c.user_id === state.currentUserId).map(cloneDemoCharge);
}

export async function listAllCharges(): Promise<AnnualCharge[]> {
  if (isSupabaseConfigured && supabase) {
    const fullRes = await supabase
      .from("annual_charges")
      .select("*, annual_charge_items(*), charge_payments(*)")
      .order("created_at", { ascending: false });

    if (!fullRes.error) {
      return (fullRes.data ?? []).map((row) => mapSupabaseCharge(row as Record<string, unknown>));
    }

    const fallbackRes = await supabase
      .from("annual_charges")
      .select("*, annual_charge_items(*)")
      .order("created_at", { ascending: false });

    if (fallbackRes.error) throw new ApiError(500, fallbackRes.error.message);
    return (fallbackRes.data ?? []).map((row) => mapSupabaseCharge(row as Record<string, unknown>));
  }

  const state = loadDemoState();
  return state.charges.map(cloneDemoCharge);
}

export interface GenerateChargesResult {
  created: number;
  updated: number;
  skippedPaid: number;
}

/**
 * Consolida todos os serviços aprovados por amigo em 1 cobrança anual PIX para o ano de referência.
 * Respeita isenção (R$ 0), cobrança proporcional (1..12 meses) e nunca sobrescreve cobranças
 * já pagas, parciais ou aguardando confirmação.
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
    if (
      existing &&
      (existing.status === "pago" ||
        existing.status === "parcial" ||
        existing.status === "aguardando_confirmacao" ||
        existing.paid_cents > 0)
    ) {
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
          paid_cents: 0,
          status,
          pix_txid: pixTxid,
          receipt_url: null,
          receipt_note: "",
          paid_at: null,
          created_at: new Date().toISOString(),
          items,
          payments: [],
        });
        created++;
      }
      saveDemoState(state);
    }
  }

  return { created, updated, skippedPaid };
}

export interface RecordPaymentInput {
  amount_cents: number;
  method?: PaymentMethod;
  paid_at?: string;
  note?: string;
}

/**
 * Registra um pagamento parcial (ou quitação do saldo restante) no histórico da cobrança
 * e atualiza automaticamente paid_cents e o status ('parcial' ou 'pago').
 */
export async function recordChargePayment(
  chargeId: number,
  input: RecordPaymentInput,
): Promise<void> {
  const amountCents = Math.round(input.amount_cents);
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    throw new ApiError(400, "Informe um valor de pagamento maior que zero.");
  }

  const all = await listAllCharges();
  const target = all.find((c) => c.id === chargeId);
  if (!target) throw new ApiError(404, "Cobrança não encontrada.");

  const remaining = getRemainingCents(target);
  if (remaining <= 0) {
    throw new ApiError(400, "Esta cobrança já está quitada.");
  }
  if (amountCents > remaining) {
    throw new ApiError(
      400,
      `O valor informado excede o saldo restante de ${(remaining / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`,
    );
  }

  const method: PaymentMethod = input.method ?? "pix";
  const paidAtIso = input.paid_at
    ? input.paid_at.includes("T")
      ? input.paid_at
      : `${input.paid_at}T12:00:00.000Z`
    : new Date().toISOString();
  const note = (input.note ?? "").trim();

  const nextPaidCents = target.paid_cents + amountCents;
  const next = computeStatusFromPaid(target.total_cents, nextPaidCents, target.due_date);

  if (isSupabaseConfigured && supabase) {
    const { data: sessionData } = await supabase.auth.getSession();
    const recordedBy = sessionData.session?.user?.id ?? null;

    const { error: payErr } = await supabase.from("charge_payments").insert({
      charge_id: chargeId,
      amount_cents: amountCents,
      method,
      paid_at: paidAtIso,
      note,
      recorded_by: recordedBy,
    });
    if (payErr) {
      if (payErr.message.includes("charge_payments")) {
        throw new ApiError(
          400,
          "Execute o SQL de migração de pagamentos parciais no Supabase (supabase/enterprise_partial_payments.sql) para habilitar o histórico de parcelas.",
        );
      }
      throw new ApiError(400, payErr.message);
    }

    const { error: updErr } = await supabase
      .from("annual_charges")
      .update({
        paid_cents: nextPaidCents,
        status: next.status,
        paid_at: next.paidAt,
      })
      .eq("id", chargeId);
    if (updErr) throw new ApiError(400, updErr.message);
    return;
  }

  const state = loadDemoState();
  const charge = state.charges.find((c) => c.id === chargeId);
  if (!charge) throw new ApiError(404, "Cobrança não encontrada.");
  if (!charge.payments) charge.payments = [];
  charge.payments.unshift({
    id: state.nextPaymentId++,
    charge_id: chargeId,
    amount_cents: amountCents,
    method,
    paid_at: paidAtIso,
    note,
    receipt_url: null,
    recorded_by: state.currentUserId,
    created_at: new Date().toISOString(),
  });
  charge.paid_cents = nextPaidCents;
  charge.status = next.status;
  charge.paid_at = next.paidAt;
  saveDemoState(state);
}

/**
 * Estorna/remove um lançamento de pagamento parcial e recalcula saldo e status da cobrança.
 */
export async function deleteChargePayment(paymentId: number, chargeId: number): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error: delErr } = await supabase.from("charge_payments").delete().eq("id", paymentId);
    if (delErr) throw new ApiError(400, delErr.message);

    // Recalcula caso o trigger não esteja instalado ou para garantia imediata
    const all = await listAllCharges();
    const charge = all.find((c) => c.id === chargeId);
    if (charge) {
      const recalculatedPaid = charge.payments.reduce((s, p) => s + p.amount_cents, 0);
      const next = computeStatusFromPaid(charge.total_cents, recalculatedPaid, charge.due_date);
      await supabase
        .from("annual_charges")
        .update({
          paid_cents: recalculatedPaid,
          status: next.status,
          paid_at: next.paidAt,
        })
        .eq("id", chargeId);
    }
    return;
  }

  const state = loadDemoState();
  const charge = state.charges.find((c) => c.id === chargeId);
  if (!charge) throw new ApiError(404, "Cobrança não encontrada.");
  charge.payments = (charge.payments ?? []).filter((p) => p.id !== paymentId);
  const recalculatedPaid = charge.payments.reduce((s, p) => s + p.amount_cents, 0);
  const next = computeStatusFromPaid(charge.total_cents, recalculatedPaid, charge.due_date);
  charge.paid_cents = recalculatedPaid;
  charge.status = next.status;
  charge.paid_at = next.paidAt;
  saveDemoState(state);
}

export async function updateChargeStatus(id: number, status: ChargeStatus): Promise<void> {
  if (status === "pago") {
    const all = await listAllCharges();
    const target = all.find((c) => c.id === id);
    if (target) {
      const remaining = getRemainingCents(target);
      if (remaining > 0) {
        try {
          await recordChargePayment(id, {
            amount_cents: remaining,
            method: "pix",
            note: "Quitação confirmada pelo admin",
          });
          return;
        } catch (err) {
          // Se a tabela charge_payments ainda não existir no Supabase, cai no update simples
          if (!(err instanceof ApiError) || !err.message.includes("enterprise_partial_payments")) {
            throw err;
          }
        }
      }
    }
  }

  const paidAt = status === "pago" ? new Date().toISOString() : null;

  if (isSupabaseConfigured && supabase) {
    const payload: Record<string, unknown> = { status, paid_at: paidAt };
    if (status === "pago") {
      const all = await listAllCharges();
      const target = all.find((c) => c.id === id);
      if (target) payload.paid_cents = target.total_cents;
    }
    const { error } = await supabase.from("annual_charges").update(payload).eq("id", id);
    if (error) {
      // Fallback caso coluna paid_cents ainda não exista
      const { error: fallbackErr } = await supabase
        .from("annual_charges")
        .update({ status, paid_at: paidAt })
        .eq("id", id);
      if (fallbackErr) throw new ApiError(400, fallbackErr.message);
    }
    return;
  }

  const state = loadDemoState();
  const charge = state.charges.find((c) => c.id === id);
  if (!charge) throw new ApiError(404, "Cobrança não encontrada.");
  charge.status = status;
  charge.paid_at = paidAt;
  if (status === "pago") charge.paid_cents = charge.total_cents;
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

/**
 * Define o parcelamento manual (1x a 12x) para uma cobrança específica de um participante.
 */
export async function updateChargeInstallments(
  chargeId: number,
  installmentCount: number,
): Promise<void> {
  const clamped = Math.max(1, Math.min(12, Math.round(installmentCount)));

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from("annual_charges")
      .update({ installment_count: clamped })
      .eq("id", chargeId);

    if (error) {
      if (error.message.includes("installment_count") || error.code === "42703") {
        throw new ApiError(
          400,
          "Coluna de parcelamento ainda não criada no Supabase. Rode o script supabase/manual_installments.sql no SQL Editor.",
        );
      }
      throw new ApiError(400, error.message);
    }
    return;
  }

  const state = loadDemoState();
  const charge = state.charges.find((c) => c.id === chargeId);
  if (!charge) throw new ApiError(404, "Cobrança não encontrada.");
  charge.installment_count = clamped;
  saveDemoState(state);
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
