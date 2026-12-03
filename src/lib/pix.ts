import type { PixKeyType } from "../types";

export interface PixPayloadInput {
  pixKey: string;
  keyType?: PixKeyType;
  receiverName: string;
  receiverCity: string;
  amount?: number;
  txid?: string;
  description?: string;
}

function stripAccents(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 \-_.@+]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, "0");
  return `${id}${len}${value}`;
}

export function normalizePixKey(key: string, keyType?: PixKeyType): string {
  const trimmed = key.trim();
  if (!trimmed) return "";

  if (keyType === "cpf" || keyType === "cnpj") {
    return trimmed.replace(/\D/g, "");
  }
  if (keyType === "telefone") {
    const digits = trimmed.replace(/\D/g, "");
    if (!digits) return "";
    if (trimmed.startsWith("+")) return `+${digits}`;
    return digits.startsWith("55") && digits.length >= 12 ? `+${digits}` : `+55${digits}`;
  }
  if (keyType === "email") {
    return trimmed.toLowerCase();
  }
  return trimmed;
}

/**
 * CRC16-CCITT (polinômio 0x1021, inicial 0xFFFF) exigido pelo padrão EMVCo / BACEN Pix.
 */
export function crc16ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Gera string PIX Copia e Cola (BR Code estático com valor exato da anuidade).
 */
export function generatePixBrCode(input: PixPayloadInput): string {
  const formattedKey = normalizePixKey(input.pixKey, input.keyType);
  if (!formattedKey) return "";

  const name = (stripAccents(input.receiverName).toUpperCase() || "ASSINA").slice(0, 25);
  const city = (stripAccents(input.receiverCity).toUpperCase() || "SAO PAULO").slice(0, 15);
  const txidClean = (input.txid ?? "***").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";

  let mai = tlv("00", "br.gov.bcb.pix") + tlv("01", formattedKey);
  if (input.description) {
    const maxDescLen = Math.max(0, 99 - mai.length - 4);
    const desc = stripAccents(input.description).slice(0, maxDescLen);
    if (desc) {
      mai += tlv("02", desc);
    }
  }

  let body = "";
  body += tlv("00", "01"); // Payload Format Indicator
  body += tlv("26", mai); // Merchant Account Information (PIX)
  body += tlv("52", "0000"); // Merchant Category Code
  body += tlv("53", "986"); // BRL
  if (typeof input.amount === "number" && input.amount > 0) {
    body += tlv("54", input.amount.toFixed(2));
  }
  body += tlv("58", "BR");
  body += tlv("59", name);
  body += tlv("60", city);
  body += tlv("62", tlv("05", txidClean));

  const withCrcPrefix = `${body}6304`;
  return `${withCrcPrefix}${crc16ccitt(withCrcPrefix)}`;
}
