import { isSupabaseConfigured } from "../lib/supabase";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export { isSupabaseConfigured };
