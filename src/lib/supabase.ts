import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!url || !anonKey) {
  throw new Error(
    "Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in environment.",
  );
}

export const supabase = createClient<Database>(url, anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    // Magic-link callbacks land on the app with `#access_token=...` in the URL;
    // letting supabase-js consume that hash signs the user in transparently.
    detectSessionInUrl: true,
    flowType: "implicit",
  },
});

export type Role = "admin" | "developer" | "client";
