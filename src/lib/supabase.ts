import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

// Trim whitespace — Vercel's env-var UI is happy to store trailing spaces if
// you accidentally paste them, which causes ERR_NAME_NOT_RESOLVED for every
// REST / Realtime call.
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

if (!url || !anonKey) {
  throw new Error(
    "Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in environment.",
  );
}

export const supabase = createClient<Database>(url, anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    // PKCE flow: magic-link redirects back with `?code=...` in the query
    // string, which survives our catch-all router redirect better than the
    // older `#access_token=...` hash did. supabase-js exchanges the code for
    // a session on app load.
    detectSessionInUrl: true,
    flowType: "pkce",
  },
});

export type Role = "admin" | "developer" | "client";
