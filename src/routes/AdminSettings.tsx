import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { useToast } from "../lib/toast";
import { useSettings } from "../lib/settings";
import { useAuth } from "../lib/auth";
import { formatIstDateTime } from "../lib/timezone";

type FormState = {
  reminder_interval_minutes: number;
  threshold1: number;
  threshold2: number;
  threshold3: number;
  auto_stop_grace_minutes: number;
  hard_stop_hours: number;
};

function defaultsFrom(t1: number, t2: number, t3: number): FormState {
  return {
    reminder_interval_minutes: 30,
    threshold1: t1,
    threshold2: t2,
    threshold3: t3,
    auto_stop_grace_minutes: 10,
    hard_stop_hours: 12,
  };
}

export function AdminSettings() {
  const toast = useToast();
  const { reload } = useSettings();
  const { profile } = useAuth();
  const [form, setForm] = useState<FormState>(defaultsFrom(3, 6, 9));
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [updatedBy, setUpdatedBy] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const { data, error: e } = await supabase
        .from("app_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();
      if (e) {
        setError(e.message);
        setLoading(false);
        return;
      }
      if (data) {
        const t = data.extension_thresholds_hours ?? [3, 6, 9];
        setForm({
          reminder_interval_minutes: data.reminder_interval_minutes,
          threshold1: t[0] ?? 3,
          threshold2: t[1] ?? 6,
          threshold3: t[2] ?? 9,
          auto_stop_grace_minutes: data.auto_stop_grace_minutes,
          hard_stop_hours: data.hard_stop_hours,
        });
        setUpdatedAt(data.updated_at);
        setUpdatedBy(data.updated_by);
      }
      setLoading(false);
    })();
  }, []);

  const validation = useMemo(() => {
    const errs: string[] = [];
    if (form.reminder_interval_minutes < 1 || form.reminder_interval_minutes > 720) {
      errs.push("Reminder interval must be between 1 and 720 minutes.");
    }
    if (form.auto_stop_grace_minutes < 1 || form.auto_stop_grace_minutes > 120) {
      errs.push("Auto-stop grace period must be between 1 and 120 minutes.");
    }
    if (form.hard_stop_hours < 1 || form.hard_stop_hours > 48) {
      errs.push("Hard stop must be between 1 and 48 hours.");
    }
    const ts = [form.threshold1, form.threshold2, form.threshold3];
    if (ts.some((t) => t < 1)) {
      errs.push("Extension thresholds must be at least 1 hour.");
    }
    if (!(ts[0] < ts[1] && ts[1] < ts[2])) {
      errs.push("Extension thresholds must be strictly increasing (e.g. 3 < 6 < 9).");
    }
    if (ts[2] >= form.hard_stop_hours) {
      errs.push("All extension thresholds must be less than the hard stop.");
    }
    return errs;
  }, [form]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (validation.length > 0) {
      setError(validation[0]);
      return;
    }
    setBusy(true);
    setError(null);
    const { error: e2 } = await supabase
      .from("app_settings")
      .update({
        reminder_interval_minutes: form.reminder_interval_minutes,
        extension_thresholds_hours: [form.threshold1, form.threshold2, form.threshold3],
        auto_stop_grace_minutes: form.auto_stop_grace_minutes,
        hard_stop_hours: form.hard_stop_hours,
        updated_by: profile?.id ?? null,
      })
      .eq("id", 1);
    setBusy(false);
    if (e2) {
      setError(e2.message);
      return;
    }
    setUpdatedAt(new Date().toISOString());
    setUpdatedBy(profile?.id ?? null);
    toast.show("Settings saved. New thresholds apply to all sessions immediately.", "success");
    await reload();
  }

  function reset() {
    setForm(defaultsFrom(3, 6, 9));
  }

  if (loading) return <div className="page-loading">Loading…</div>;

  return (
    <>
      <header className="topbar"><h1>Settings</h1></header>
      <p className="muted">
        Tune the reminder and auto-stop thresholds. Changes apply to all open sessions immediately.
      </p>

      <form onSubmit={save} className="card-surface" style={{ padding: 24, maxWidth: 720 }}>
        <h2 style={{ marginTop: 0 }}>Reminder timings</h2>
        <label>
          <span>Reminder interval (minutes)</span>
          <input
            type="number"
            min={1}
            max={720}
            value={form.reminder_interval_minutes}
            onChange={(e) => setForm({ ...form, reminder_interval_minutes: Number(e.target.value) })}
          />
          <span className="muted small" style={{ textTransform: "none", letterSpacing: 0 }}>
            How often a "still working?" toast/notification fires (default 30).
          </span>
        </label>

        <h2>Extension prompts</h2>
        <p className="muted small" style={{ textTransform: "none", letterSpacing: 0 }}>
          When an active session crosses each threshold, a modal asks the developer to extend or stop.
          If they ignore it, the session auto-stops after the grace period below.
        </p>
        <div className="grid-2">
          <label>
            <span>1st threshold (hours)</span>
            <input type="number" min={1} value={form.threshold1}
              onChange={(e) => setForm({ ...form, threshold1: Number(e.target.value) })} />
          </label>
          <label>
            <span>2nd threshold (hours)</span>
            <input type="number" min={1} value={form.threshold2}
              onChange={(e) => setForm({ ...form, threshold2: Number(e.target.value) })} />
          </label>
        </div>
        <label>
          <span>3rd threshold (hours)</span>
          <input type="number" min={1} value={form.threshold3}
            onChange={(e) => setForm({ ...form, threshold3: Number(e.target.value) })} />
        </label>
        <label>
          <span>Auto-stop grace period (minutes)</span>
          <input
            type="number"
            min={1}
            max={120}
            value={form.auto_stop_grace_minutes}
            onChange={(e) => setForm({ ...form, auto_stop_grace_minutes: Number(e.target.value) })}
          />
          <span className="muted small" style={{ textTransform: "none", letterSpacing: 0 }}>
            How long to wait after a threshold modal before auto-stopping if ignored (default 10).
          </span>
        </label>

        <h2>Hard stop</h2>
        <label>
          <span>Maximum session length (hours)</span>
          <input
            type="number"
            min={1}
            max={48}
            value={form.hard_stop_hours}
            onChange={(e) => setForm({ ...form, hard_stop_hours: Number(e.target.value) })}
          />
          <span className="muted small" style={{ textTransform: "none", letterSpacing: 0 }}>
            Sessions hard-stop with stop_reason=max_duration_reached at this active-elapsed time (default 12).
          </span>
        </label>

        {validation.length > 0 && (
          <div className="error">
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {validation.map((m) => <li key={m}>{m}</li>)}
            </ul>
          </div>
        )}
        {error && <div className="error">{error}</div>}

        <div style={{ display: "flex", gap: 8, justifyContent: "space-between", alignItems: "center", marginTop: 16 }}>
          <div className="muted small">
            {updatedAt ? `Last updated ${formatIstDateTime(updatedAt)}${updatedBy ? "" : " (system)"}.` : ""}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={reset} disabled={busy}>Reset to defaults</button>
            <button type="submit" className="primary" disabled={busy || validation.length > 0}>
              <span className="icon sm">save</span>
              {busy ? "Saving…" : "Save settings"}
            </button>
          </div>
        </div>
      </form>
    </>
  );
}
