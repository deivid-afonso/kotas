import { describe, expect, it } from "vitest";
import { crc16ccitt, generatePixBrCode, normalizePixKey } from "../lib/pix";

describe("PIX BR Code generator", () => {
  it("computes standard CRC16-CCITT checksum", () => {
    // Standard test vector for CRC16-CCITT (0x1021, init 0xFFFF): "123456789" -> "29B1"
    expect(crc16ccitt("123456789")).toBe("29B1");
  });

  it("normalizes keys according to type", () => {
    expect(normalizePixKey("123.456.789-01", "cpf")).toBe("12345678901");
    expect(normalizePixKey("(11) 99999-8888", "telefone")).toBe("+5511999998888");
    expect(normalizePixKey("  User@Email.COM ", "email")).toBe("user@email.com");
  });

  it("generates a valid EMVCo PIX payload with exact amount and valid CRC", () => {
    const code = generatePixBrCode({
      pixKey: "teste@assina.com",
      keyType: "email",
      receiverName: "João da Silva",
      receiverCity: "São Paulo",
      amount: 258.84,
      txid: "ASSINA2026C01",
    });

    expect(code.startsWith("000201")).toBe(true);
    expect(code).toContain("br.gov.bcb.pix");
    expect(code).toContain("5303986");
    expect(code).toContain("5406258.84");
    expect(code).toContain("5802BR");
    expect(code).toContain("JOAO DA SILVA");
    expect(code).toContain("SAO PAULO");
    expect(code).toContain("ASSINA2026C01");

    // Verify trailing CRC16 matches computed CRC of everything before the last 4 chars
    const withoutCrc = code.slice(0, -4);
    const actualCrc = code.slice(-4);
    expect(actualCrc).toBe(crc16ccitt(withoutCrc));
  });

  it("returns empty string when pixKey is missing", () => {
    expect(
      generatePixBrCode({
        pixKey: "",
        receiverName: "Assina",
        receiverCity: "SP",
        amount: 100,
      }),
    ).toBe("");
  });
});
