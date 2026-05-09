export const STOP_REASON_LABELS: Record<string, string> = {
  manual_stop: "Stopped manually",
  browser_closed: "Browser closed",
  browser_closed_while_paused: "Browser closed (paused)",
  recovered_after_browser_close: "Recovered after browser close",
  ignored_timer_prompt: "Auto-stopped (ignored prompt)",
  max_duration_reached: "Max duration reached (12h)",
  admin_force_stop: "Force-stopped by admin",
  client_deactivated: "Stopped — client deactivated",
  task_deactivated: "Stopped — task deactivated",
  admin_adjusted: "Admin-adjusted",
};

export function stopReasonLabel(reason: string | null | undefined): string {
  if (!reason) return "";
  return STOP_REASON_LABELS[reason] ?? reason;
}
