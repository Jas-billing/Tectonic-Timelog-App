import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";
import { supabase } from "./supabase";

export type ReminderSettings = {
  reminderIntervalMs: number;
  extensionThresholdsHours: number[];
  autoStopGraceMs: number;
  hardStopHours: number;
  // Multiplier so threshold UIs that quote "hours" still scale in fast mode.
  hourMs: number;
};

const HOUR_MS_REAL = 60 * 60 * 1000;
const FAST_HOUR_MS = 60 * 1000; // 1 minute

function isFastMode() {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("reminders") === "fast";
}

export const DEFAULT_SETTINGS: ReminderSettings = {
  reminderIntervalMs: 30 * 60 * 1000,
  extensionThresholdsHours: [3, 6, 9],
  autoStopGraceMs: 10 * 60 * 1000,
  hardStopHours: 12,
  hourMs: HOUR_MS_REAL,
};

const FAST_OVERRIDE: Partial<ReminderSettings> = {
  reminderIntervalMs: 60 * 1000,
  autoStopGraceMs: 30 * 1000,
  hourMs: FAST_HOUR_MS,
};

type Ctx = {
  settings: ReminderSettings;
  loading: boolean;
  reload: () => Promise<void>;
};

const SettingsContext = createContext<Ctx | undefined>(undefined);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<ReminderSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);

  const apply = useCallback((row: {
    reminder_interval_minutes: number;
    extension_thresholds_hours: number[];
    auto_stop_grace_minutes: number;
    hard_stop_hours: number;
  } | null) => {
    if (!row) {
      setSettings({ ...DEFAULT_SETTINGS, ...(isFastMode() ? FAST_OVERRIDE : {}) });
      return;
    }
    const base: ReminderSettings = {
      reminderIntervalMs: row.reminder_interval_minutes * 60 * 1000,
      extensionThresholdsHours: row.extension_thresholds_hours,
      autoStopGraceMs: row.auto_stop_grace_minutes * 60 * 1000,
      hardStopHours: row.hard_stop_hours,
      hourMs: HOUR_MS_REAL,
    };
    setSettings({ ...base, ...(isFastMode() ? FAST_OVERRIDE : {}) });
  }, []);

  const reload = useCallback(async () => {
    const { data, error } = await supabase
      .from("app_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();
    if (error) {
      console.warn("[settings] load failed, using defaults", error);
      apply(null);
    } else {
      apply(data);
    }
    setLoading(false);
  }, [apply]);

  useEffect(() => {
    void reload();
    // Re-fetch when an admin updates settings via realtime.
    const channel = supabase
      .channel("app-settings")
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "app_settings" },
        () => void reload(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [reload]);

  const value = useMemo<Ctx>(() => ({ settings, loading, reload }), [settings, loading, reload]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used inside SettingsProvider");
  return ctx;
}
