import { DEFAULT_SERVICES, DEFAULT_SETTINGS } from "../data";
import type { AnnualCharge, AppSettings, Service, ServiceRequest, UserProfile } from "../types";

export interface DemoUser extends UserProfile {
  password: string;
}

export interface DemoState {
  users: DemoUser[];
  currentUserId: string | null;
  services: Service[];
  requests: ServiceRequest[];
  charges: AnnualCharge[];
  settings: AppSettings;
  nextServiceId: number;
  nextRequestId: number;
  nextChargeId: number;
  nextPaymentId: number;
}

const STORAGE_KEY = "assina_demo_state_v6";

function createInitialState(): DemoState {
  return {
    users: [
      {
        id: "demo-admin-1",
        name: "Admin Assina",
        email: "admin@assina.local",
        phone: "",
        role: "admin",
        password: "admin123",
        created_at: new Date().toISOString(),
      },
    ],
    currentUserId: null,
    services: DEFAULT_SERVICES.map((s) => ({ ...s })),
    requests: [],
    charges: [],
    settings: { ...DEFAULT_SETTINGS },
    nextServiceId: DEFAULT_SERVICES.length + 1,
    nextRequestId: 1,
    nextChargeId: 1,
    nextPaymentId: 1,
  };
}

let memoryState: DemoState | null = null;

export function loadDemoState(): DemoState {
  if (memoryState) return memoryState;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      memoryState = parsed;
      return parsed;
    }
  } catch {
    /* ignore storage errors */
  }
  memoryState = createInitialState();
  saveDemoState(memoryState);
  return memoryState;
}

export function saveDemoState(state: DemoState): void {
  memoryState = state;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore storage errors */
  }
}

export function resetDemoState(): void {
  memoryState = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
