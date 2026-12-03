import { describe, expect, it } from "vitest";
import { DEFAULT_SERVICES } from "../data";
import { calcAnnualShare } from "../utils";

describe("default services integrity (+20% safety margin)", () => {
  it("contains all 9 services from the spreadsheet", () => {
    expect(DEFAULT_SERVICES).toHaveLength(9);
    const names = DEFAULT_SERVICES.map((s) => s.name);
    expect(names).toContain("Netflix");
    expect(names).toContain("Amazon Prime");
    expect(names).toContain("Disney+");
    expect(names).toContain("HBO Max");
    expect(names).toContain("Apple TV+");
    expect(names).toContain("Spotify");
    expect(names).toContain("YouTube Premium");
    expect(names).toContain("Premiere");
    expect(names).toContain("PlayStation Plus");
  });

  it("applies +20% safety margin on top of real annual share", () => {
    for (const s of DEFAULT_SERVICES) {
      expect(s.annualValue).toBeGreaterThan(0);
      expect(s.seats).toBeGreaterThan(0);
      expect(s.safetyMarginPct).toBe(20);
      expect(s.chargeValue).toBe(calcAnnualShare(s.annualValue, s.seats, 20));
      expect(s.chargeValue).toBeGreaterThan(s.annualValue / s.seats);
    }
  });
});
