export type Role = "admin" | "user";

export type ChargeStatus =
  | "pendente"
  | "parcial"
  | "aguardando_confirmacao"
  | "pago"
  | "vencido"
  | "isento"
  | "cancelado";

export type PaymentMethod = "pix" | "dinheiro" | "ajuste" | "outro";

export type RequestStatus = "solicitado" | "aprovado" | "recusado" | "pausado" | "removido";

export type PixKeyType = "cpf" | "cnpj" | "email" | "telefone" | "aleatoria";

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: Role;
  is_registered?: boolean;
  created_at?: string;
}

export interface Service {
  id: number;
  name: string;
  plan: string;
  annualValue: number;
  safetyMarginPct: number;
  chargeValue: number;
  contractedAt: string;
  renewsAt: string;
  seats: number;
  participants: number;
  color: string;
  notes: string;
  active?: boolean;
  groupNumber?: number;
  groupLabel?: string;
  isOpen?: boolean;
}

export interface ServiceInput {
  name: string;
  plan: string;
  annualValue: number;
  safetyMarginPct: number;
  chargeValue: number;
  contractedAt: string;
  renewsAt: string;
  seats: number;
  color: string;
  notes: string;
  groupNumber?: number;
  groupLabel?: string;
  isOpen?: boolean;
}

export interface ServiceRequest {
  id: number;
  user_id: string;
  service_id: number;
  service_name: string;
  status: RequestStatus;
  is_exempt: boolean;
  months_charged: number;
  custom_charge_cents: number | null;
  created_at: string;
  decided_at?: string | null;
  user_name?: string;
  user_email?: string;
}

export interface AnnualChargeItem {
  id?: number;
  service_id: number;
  service_name: string;
  base_cents: number;
  adjustment_cents: number;
  adjustment_reason: string;
  months_charged: number;
}

export interface ChargePayment {
  id: number;
  charge_id: number;
  amount_cents: number;
  method: PaymentMethod;
  paid_at: string;
  note: string;
  receipt_url: string | null;
  recorded_by?: string | null;
  created_at: string;
}

export interface InstallmentItem {
  number: number;
  total: number;
  amount_cents: number;
  paid_cents: number;
  remaining_cents: number;
  due_date: string;
  status: "pago" | "parcial" | "pendente" | "vencido";
}

export interface AnnualCharge {
  id: number;
  user_id: string;
  participant_name: string;
  reference_year: number;
  due_date: string;
  total_cents: number;
  paid_cents: number;
  installment_count?: number;
  status: ChargeStatus;
  pix_txid: string;
  receipt_url: string | null;
  receipt_note: string;
  paid_at: string | null;
  created_at: string;
  items: AnnualChargeItem[];
  payments: ChargePayment[];
}

export interface AppSettings {
  pix_key: string;
  pix_key_type: PixKeyType;
  pix_receiver_name: string;
  pix_receiver_city: string;
  pix_link: string;
  default_safety_margin_pct: number;
  reference_year: number;
}
