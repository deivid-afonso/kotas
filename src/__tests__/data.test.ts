import { describe, expect, it } from "vitest";
import { DEFAULT_SERVICES } from "../data";
import { calcAnnualShare } from "../utils";

describe("default services catalog integrity", () => {
  it("contains 24 services including Duolingo and shareable AI plans, without removed ones", () => {
    expect(DEFAULT_SERVICES).toHaveLength(24);
    const names = DEFAULT_SERVICES.map((s) => s.name);

    for (const required of [
      "Netflix",
      "Amazon Prime",
      "Disney+",
      "HBO Max",
      "Apple TV+",
      "Spotify",
      "YouTube Premium",
      "Premiere",
      "PlayStation Plus",
      "Duolingo",
      "Paramount+",
      "Globoplay",
      "Crunchyroll",
      "Google AI Pro (Gemini)",
      "ChatGPT Plus",
      "Claude Pro",
      "Perplexity Pro",
      "Canva Pro (IA)",
    ]) {
      expect(names).toContain(required);
    }

    for (const removed of ["Deezer", "Apple Music", "Nintendo Switch Online", "Xbox Game Pass"]) {
      expect(names).not.toContain(removed);
    }
  });

  it("parameterizes all services consistently with +20% on base annual share", () => {
    for (const s of DEFAULT_SERVICES) {
      expect(s.annualValue).toBeGreaterThan(0);
      expect(s.seats).toBeGreaterThan(0);
      expect(s.safetyMarginPct).toBe(20);
      expect(s.chargeValue).toBe(calcAnnualShare(s.annualValue, s.seats, 20));
      expect(s.chargeValue).toBeGreaterThan(s.annualValue / s.seats);
    }
  });
});
