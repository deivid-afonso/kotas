import { describe, expect, it } from "vitest";
import { brl, calcAnnualShare, calcProportionalCents, formatDate } from "../utils";

describe("brl", () => {
  it("formats positive values", () => {
    expect(brl(1308.8)).toContain("1.308,80");
  });

  it("formats zero", () => {
    expect(brl(0)).toContain("0,00");
  });
});

describe("formatDate", () => {
  it("formats ISO date to pt-BR", () => {
    expect(formatDate("2026-08-01")).toBe("01/08/2026");
  });
});

describe("calcAnnualShare", () => {
  it("adds 20% safety margin on top of per-seat real cost", () => {
    // Netflix: 862.80 / 4 = 215.70 -> * 1.20 = 258.84
    expect(calcAnnualShare(862.8, 4, 20)).toBe(258.84);
    // Amazon Prime: 166.80 / 3 = 55.60 -> * 1.20 = 66.72
    expect(calcAnnualShare(166.8, 3, 20)).toBe(66.72);
    // Zero margin
    expect(calcAnnualShare(600, 6, 0)).toBe(100);
  });

  it("handles invalid inputs safely", () => {
    expect(calcAnnualShare(0, 4, 20)).toBe(0);
    expect(calcAnnualShare(500, 0, 20)).toBe(0);
  });
});

describe("calcProportionalCents", () => {
  it("calculates proportional annual charge for partial months", () => {
    expect(calcProportionalCents(12000, 12)).toBe(12000);
    expect(calcProportionalCents(12000, 9)).toBe(9000);
    expect(calcProportionalCents(12000, 6)).toBe(6000);
  });
});
