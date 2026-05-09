import { useEffect, useState } from "react";
import type { Database } from "../lib/database.types";
import { extendSession, stopSession } from "../lib/sessions";
import { useSettings } from "../lib/settings";

type Session = Database["public"]["Tables"]["time_sessions"]["Row"];

export function ExtensionModal({
  session,
  thresholdHours,
  onClose,
}: {
  session: Session;
  thresholdHours: number;
  onClose: (changed: boolean) => void;
}) {
  const { settings } = useSettings();
  const startMs = new Date(session.start_time).getTime();
  const thresholdMs = startMs + thresholdHours * settings.hourMs;
  const deadlineMs = thresholdMs + settings.autoStopGraceMs;
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-stop when grace period elapses without action.
  useEffect(() => {
    if (now < deadlineMs) return;
    let cancelled = false;
    void (async () => {
      const res = await stopSession(
        session.id,
        new Date(deadlineMs),
        "ignored_timer_prompt",
        true,
      );
      if (!cancelled) {
        if (res.error) setError(res.error);
        onClose(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [now, deadlineMs, session.id, onClose]);

  const remainingMs = Math.max(0, deadlineMs - now);
  const remainingMin = Math.floor(remainingMs / 60000);
  const remainingSec = Math.floor((remainingMs % 60000) / 1000);

  async function onExtend() {
    setBusy(true);
    setError(null);
    // Roll deadline forward to the next configured threshold (if any),
    // otherwise reuse the same gap as the current threshold.
    const next = settings.extensionThresholdsHours.find((h) => h > thresholdHours);
    const nextDeadline = next
      ? new Date(startMs + next * settings.hourMs)
      : new Date(thresholdMs + thresholdHours * settings.hourMs);
    const res = await extendSession(session.id, thresholdHours, nextDeadline);
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    onClose(true);
  }

  async function onStop() {
    setBusy(true);
    setError(null);
    const res = await stopSession(session.id, new Date(), "manual_stop", false);
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    onClose(true);
  }

  return (
    <div className="modal-backdrop">
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Timer running for {thresholdHours} hours</h2>
        <p>
          {session.client_name_snapshot} — {session.task_name_snapshot}
        </p>
        <p>
          Auto-stop in{" "}
          <strong>
            {String(remainingMin).padStart(2, "0")}:
            {String(remainingSec).padStart(2, "0")}
          </strong>{" "}
          unless extended.
        </p>
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          <button type="button" onClick={() => void onStop()} disabled={busy}>
            Stop now
          </button>
          <button type="button" onClick={() => void onExtend()} disabled={busy}>
            Extend
          </button>
        </div>
      </div>
    </div>
  );
}
