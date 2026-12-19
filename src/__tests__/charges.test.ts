import { describe, expect, it, beforeEach } from "vitest";
import { login, register } from "../api/auth";
import {
  deleteChargePayment,
  generateAnnualCharges,
  listAllCharges,
  recordChargePayment,
  updateChargeInstallments,
} from "../api/charges";
import { resetDemoState } from "../api/demoStore";
import {
  adminAssignToGroup,
  adminMoveGroup,
  createRequest,
  listAllRequests,
  updateRequestStatus,
} from "../api/requests";
import { cloneServiceGroup, listServices, toggleServiceOpen } from "../api/services";
import { createManualParticipant, listUsers } from "../api/users";
import { getPaidCents, getPaymentProgressPct, getRemainingCents } from "../utils";

beforeEach(() => {
  resetDemoState();
  try {
    localStorage.clear();
  } catch {
    /* ok */
  }
});

describe("Partial payments lifecycle", () => {
  it("supports partial payment, overpayment prevention, full settlement, reversal, and regeneration protection", async () => {
    // 1. Register friend and request Netflix (id 1)
    await register("Vanessa Teste", "vanessa@test.com", "123456");
    await createRequest(1, "Netflix");

    // 2. Admin approves and generates 2026 annual charge
    await login("admin@assina.local", "admin123");
    const reqs = await listAllRequests();
    expect(reqs).toHaveLength(1);
    await updateRequestStatus(reqs[0].id, { status: "aprovado", months_charged: 12, is_exempt: false });

    const gen = await generateAnnualCharges(2026, "2026-12-30");
    expect(gen.created).toBe(1);

    let charges = await listAllCharges();
    expect(charges).toHaveLength(1);
    const charge = charges[0];
    expect(charge.status).toBe("pendente");
    expect(charge.total_cents).toBeGreaterThan(0);

    // 3. Record 1st partial payment (10000 cents = R$ 100,00)
    await recordChargePayment(charge.id, { amount_cents: 10000, method: "pix", note: "1a parcela" });
    charges = await listAllCharges();
    expect(charges[0].status).toBe("parcial");
    expect(getPaidCents(charges[0])).toBe(10000);
    expect(getRemainingCents(charges[0])).toBe(charge.total_cents - 10000);
    expect(getPaymentProgressPct(charges[0])).toBeGreaterThan(0);
    expect(charges[0].payments).toHaveLength(1);

    // 4. Reject overpayment above remaining balance
    await expect(
      recordChargePayment(charge.id, { amount_cents: charge.total_cents }),
    ).rejects.toThrow(/excede o saldo restante/i);

    // 5. Regenerating charges must preserve partial charge (not overwrite back to pendente)
    const regen = await generateAnnualCharges(2026, "2026-12-30");
    expect(regen.skippedPaid).toBe(1);
    expect(regen.updated).toBe(0);

    // 6. Pay remaining balance -> transitions automatically to 'pago'
    const remaining = getRemainingCents(charges[0]);
    await recordChargePayment(charge.id, { amount_cents: remaining, method: "pix", note: "Quitacao" });
    charges = await listAllCharges();
    expect(charges[0].status).toBe("pago");
    expect(getRemainingCents(charges[0])).toBe(0);
    expect(charges[0].paid_at).not.toBeNull();
    expect(charges[0].payments).toHaveLength(2);

    // 7. Reverse the 2nd payment -> reverts cleanly back to 'parcial'
    const secondPaymentId = charges[0].payments[0].id;
    await deleteChargePayment(secondPaymentId, charge.id);
    charges = await listAllCharges();
    expect(charges[0].status).toBe("parcial");
    expect(getPaidCents(charges[0])).toBe(10000);
    expect(charges[0].payments).toHaveLength(1);

    // 8. Configure manual installment plan (3x) for this specific user
    await updateChargeInstallments(charge.id, 3);
    charges = await listAllCharges();
    expect(charges[0].installment_count).toBe(3);

    // 9. Adding a NEW approved service to an existing partial charge appends it without wiping payments
    await login("vanessa@test.com", "123456");
    await createRequest(2, "Amazon Prime");
    await login("admin@assina.local", "admin123");
    const updatedReqs = await listAllRequests();
    const newReq = updatedReqs.find((r) => r.service_id === 2)!;
    await updateRequestStatus(newReq.id, { status: "aprovado", months_charged: 12, is_exempt: false });

    const beforeTotal = charges[0].total_cents;
    const appendRes = await generateAnnualCharges(2026, "2026-12-30");
    expect(appendRes.updated).toBe(1);
    charges = await listAllCharges();
    expect(charges[0].items).toHaveLength(2);
    expect(charges[0].total_cents).toBeGreaterThan(beforeTotal);
    expect(getPaidCents(charges[0])).toBe(10000);
    expect(charges[0].status).toBe("parcial");
  });

  it("supports multiple service groups, closing/opening groups, manual participants, and moving between groups", async () => {
    await login("admin@assina.local", "admin123");

    const initialSvcs = await listServices();
    const netflix1 = initialSvcs.find((s) => s.name === "Netflix")!;
    await toggleServiceOpen(netflix1.id, false);
    const netflix2 = await cloneServiceGroup(netflix1, initialSvcs);
    expect(netflix2.groupNumber).toBe(2);
    expect(netflix2.groupLabel).toBe("Grupo 2");
    expect(netflix2.isOpen).toBe(true);

    const manual = await createManualParticipant({ name: "Amigo Antigo", phone: "11988887777" });
    expect(manual.is_registered).toBe(false);
    const allUsers = await listUsers();
    expect(allUsers.some((u) => u.id === manual.id && u.is_registered === false)).toBe(true);

    const assigned = await adminAssignToGroup({
      userId: manual.id,
      serviceId: netflix1.id,
      serviceName: "Netflix · Grupo 1",
    });
    expect(assigned.status).toBe("aprovado");

    await adminMoveGroup(assigned.id, netflix2.id, "Netflix · Grupo 2");
    const reqsAfterMove = await listAllRequests();
    const moved = reqsAfterMove.find((r) => r.id === assigned.id)!;
    expect(moved.service_id).toBe(netflix2.id);
    expect(moved.service_name).toBe("Netflix · Grupo 2");
  });
});
