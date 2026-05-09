import { useEffect } from "react";
import { useToast } from "../lib/toast";
import {
  extendSession,
  pauseSession,
  resumeSession,
  stopSession,
} from "../lib/sessions";
import { useSettings } from "../lib/settings";

type Message = {
  type: "timelog-reminder-action";
  sessionId: string;
  action: "ok" | "pause" | "stop" | "extend";
  kind: "reminder" | "threshold";
  thresholdHours: number | null;
};

// App-wide listener for service-worker notification clicks.
// onChanged fires after a successful action so the page can refresh its data.
export function useNotificationActions(onChanged?: () => void) {
  const toast = useToast();
  const { settings } = useSettings();

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.serviceWorker) return;

    async function handle(event: MessageEvent) {
      const msg = event.data as Message | undefined;
      if (!msg || msg.type !== "timelog-reminder-action") return;
      const { sessionId, action, thresholdHours } = msg;
      if (!sessionId) return;

      try {
        if (action === "pause") {
          const r = await pauseSession(sessionId);
          if (r.error) {
            toast.show(`Pause failed: ${r.error}`, "error");
            return;
          }
          toast.show("Session paused.", "success");
        } else if (action === "stop") {
          const r = await stopSession(sessionId, new Date(), "manual_stop", false);
          if (r.error) {
            toast.show(`Stop failed: ${r.error}`, "error");
            return;
          }
          toast.show("Session stopped.", "success");
        } else if (action === "extend" && thresholdHours != null) {
          // Extend by the gap to the next configured threshold, falling back
          // to one threshold-step beyond the current one.
          const next = settings.extensionThresholdsHours.find((h) => h > thresholdHours);
          const newDeadlineHours = next ?? thresholdHours + thresholdHours;
          const newDeadline = new Date(Date.now() + (newDeadlineHours - thresholdHours) * settings.hourMs);
          const r = await extendSession(sessionId, thresholdHours, newDeadline);
          if (r.error) {
            toast.show(`Extend failed: ${r.error}`, "error");
            return;
          }
          toast.show("Session extended.", "success");
        } else if (action === "ok") {
          // Acknowledge — also try to resume if currently paused so the user
          // can act on a paused session via the notification.
          const r = await resumeSession(sessionId);
          // Resume is best-effort: if not paused, the RPC returns an error;
          // we silently ignore that case.
          if (!r.error) toast.show("Session resumed.", "success");
        }
        onChanged?.();
      } catch (err) {
        console.error("[notif-action] handler error", err);
      }
    }

    navigator.serviceWorker.addEventListener("message", handle);
    return () => navigator.serviceWorker.removeEventListener("message", handle);
  }, [toast, settings, onChanged]);
}
