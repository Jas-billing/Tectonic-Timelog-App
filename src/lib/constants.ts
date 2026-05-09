export const REPORTING_TIMEZONE = "Asia/Kolkata";

// `?reminders=fast` in the URL collapses the reminder ladder so testers can
// exercise the full schedule in ~12 minutes instead of 12 hours:
//   reminder every 1 minute, extension modals at 3/6/9 minutes, hard stop 12 min.
function hasFastRemindersFlag() {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("reminders") === "fast";
}
const FAST = hasFastRemindersFlag();

export const REMINDER_INTERVAL_MS = FAST ? 60 * 1000 : 30 * 60 * 1000;
export const EXTENSION_THRESHOLDS_HOURS = [3, 6, 9] as const;
export const HARD_STOP_HOURS = 12;
export const AUTO_STOP_GRACE_MS = FAST ? 30 * 1000 : 10 * 60 * 1000;
// Multiplier used by the reminder hook to convert the documented 1h-based
// thresholds (3,6,9,12) into testable wall-clock distances.
export const HOUR_MS = FAST ? 60 * 1000 : 60 * 60 * 1000;

export const NOTES_MAX = 1000;

export type StopReason =
  | "manual_stop"
  | "browser_closed"
  | "recovered_after_browser_close"
  | "ignored_timer_prompt"
  | "max_duration_reached"
  | "admin_force_stop"
  | "client_deactivated"
  | "task_deactivated"
  | "admin_adjusted";
