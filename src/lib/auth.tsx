import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import type { Database } from "./database.types";

export type Role = "admin" | "developer" | "client";
export type Profile = Database["public"]["Tables"]["users"]["Row"] & {
  role: Role;
};

type AuthState = {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthState | undefined>(undefined);

async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    console.error("[auth] fetchProfile error", { userId, error });
    return null;
  }
  if (!data) {
    console.warn("[auth] no profile row for", userId);
  }
  return (data as Profile) ?? null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) {
      setProfile(null);
      return;
    }
    const p = await fetchProfile(s.user.id);
    setProfile(p);
  }, []);

  useEffect(() => {
    let cancelled = false;
    // CRITICAL: don't await DB queries inside the onAuthStateChange callback.
    // supabase-js v2 holds an internal lock during the callback that blocks
    // any PostgREST request — so we capture the session synchronously and
    // schedule the profile fetch via setTimeout(0) to escape the lock.
    // We also flip `loading` back on while the profile fetch is in flight so
    // routes that key off `(session && !profile)` don't fire prematurely
    // (the redirect to /pending used to race the SIGNED_IN event).
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (cancelled) return;
      console.log("[auth] event", event, "hasSession:", !!s);
      setSession(s);
      if (!s) {
        setProfile(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      const userId = s.user.id;
      setTimeout(() => {
        if (cancelled) return;
        void (async () => {
          try {
            const p = await fetchProfile(userId);
            if (!cancelled) setProfile(p);
          } finally {
            if (!cancelled) setLoading(false);
          }
        })();
      }, 0);
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
    // The onAuthStateChange listener handles state — including flipping
    // `loading` while the profile fetch resolves so the Login redirect
    // doesn't race the session being set.
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setSession(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    await loadProfile(session);
  }, [session, loadProfile]);

  const value = useMemo<AuthState>(
    () => ({ loading, session, profile, signIn, signOut, refreshProfile }),
    [loading, session, profile, signIn, signOut, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export function homeForRole(role: Role): string {
  switch (role) {
    case "admin":
      return "/admin";
    case "developer":
      return "/dashboard";
    case "client":
      return "/client";
  }
}
