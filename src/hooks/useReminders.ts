import { useEffect, useRef } from "react";
import { showBrowserNotification } from "../lib/notifications";
import { showActionableNotification } from "../lib/sw";
import { useToast } from "../lib/toast";
import { activeElapsedSeconds, pauseSession, stopSession } from "../lib/sessions";
import { useSettings } from "../lib/settings";
import type { Database } from "../lib/database.types";

type Session = Database["public"]["Tables"]["time_sessions"]["Row"];
type Pause = Database["public"]["Tables"]["time_session_pauses"]["Row"];

type ReminderHandlers = {
  onExtensionDue: (session: Session, thresholdHours: number) => void;
  onHardStop: (session: Session) => void;
  /** Called after a toast action successfully mutates a session so the
   * dashboard can refresh its data. */
  onActionTaken?: () => void;
};

export function useReminders(
  sessions: Session[],
  openPauseBySessionId: Map<string, Pause>,
  handlers: ReminderHandlers,
) {
  const toast = useToast();
  const { settings } = useSettings();
  const seenRef = useRef<Map<string, Set<string>>>(new Map());
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const { reminderIntervalMs, extensionThresholdsHours, hardStopHours, hourMs } = settings;

    function tick() {
      const now = Date.now();
      for (const s of sessions) {
        if (s.end_time != null) continue;
        const open = openPauseBySessionId.get(s.id) ?? null;
        const activeMs = activeElapsedSeconds(s, open, now) * 1000;
        if (activeMs < 0) continue;

        let seen = seenRef.current.get(s.id);
        if (!seen) {
          seen = new Set();
          seenRef.current.set(s.id, seen);
        }

        const reminderCount = Math.floor(activeMs / reminderIntervalMs);
        for (let i = 1; i <= reminderCount; i++) {
          const key = `r:${i}`;
          if (seen.has(key)) continue;
          const reminderMs = i * reminderIntervalMs;
          const coincidesWithThreshold =
            extensionThresholdsHours.some((h) => h * hourMs === reminderMs) ||
            hardStopHours * hourMs === reminderMs;
          if (!coincidesWithThreshold) {
            const msg = `Timer still running for ${s.client_name_snapshot} — ${s.task_name_snapshot}. Still working?`;
            console.log("[reminder] periodic", s.id, "iteration", i);
            const sid = s.id;
            // Show an actionable in-app toast — macOS Focus mode / OS settings
            // can silently swallow system notifications, so the toast is the
            // guaranteed in-page surface AND it carries the same actions.
            toast.show(msg, "info", {
              actions: [
                {
                  label: "Continue",
                  onClick: () => {
                    // Acknowledge — keep the timer running, just dismiss.
                  },
                },
                {
                  label: "Pause",
                  onClick: () => {
                    void (async () => {
                      const res = await pauseSession(sid);
                      if (res.error) {
                        toast.show(`Pause failed: ${res.error}`, "error");
                        return;
                      }
                      toast.show("Session paused.", "success");
                      handlersRef.current.onActionTaken?.();
                    })();
                  },
                },
                {
                  label: "Stop",
                  danger: true,
                  onClick: () => {
                    void (async () => {
                      const res = await stopSession(sid, new Date(), "manual_stop", false);
                      if (res.error) {
                        toast.show(`Stop failed: ${res.error}`, "error");
                        return;
                      }
                      toast.show("Session stopped.", "success");
                      handlersRef.current.onActionTaken?.();
                    })();
                  },
                },
              ],
            });
            // Plus actionable OS notification (best-effort).
            void showActionableNotification({
              title: "TimeLog reminder",
              body: msg,
              sessionId: s.id,
              kind: "reminder",
            }).then((shown) => {
              if (!shown) showBrowserNotification("TimeLog reminder", msg);
            });
          }
          seen.add(key);
        }

        for (const h of extensionThresholdsHours) {
          const key = `t:${h}`;
          if (seen.has(key)) continue;
          if (activeMs >= h * hourMs) {
            console.log("[reminder] extension due", s.id, "at active", h, "h");
            // Fire the actionable notification AND the in-app modal so the
            // user can act from either surface; whichever they use first wins.
            void showActionableNotification({
              title: `TimeLog — ${h}h threshold`,
              body: `${s.client_name_snapshot} — ${s.task_name_snapshot} has been active for ${h} hours.`,
              sessionId: s.id,
              kind: "threshold",
              thresholdHours: h,
              requireInteraction: true,
            });
            handlersRef.current.onExtensionDue(s, h);
            seen.add(key);
          }
        }

        const hardKey = "hard";
        if (!seen.has(hardKey) && activeMs >= hardStopHours * hourMs) {
          console.log("[reminder] hard stop", s.id);
          handlersRef.current.onHardStop(s);
          seen.add(hardKey);
        }
      }
    }

    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sessions, openPauseBySessionId, toast, settings]);

  useEffect(() => {
    const ids = new Set(sessions.map((s) => s.id));
    for (const k of seenRef.current.keys()) {
      if (!ids.has(k)) seenRef.current.delete(k);
    }
  }, [sessions]);
}
