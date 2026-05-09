// Service worker registration + helpers for actionable notifications.

let registrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function registerNotificationSw(): Promise<ServiceWorkerRegistration | null> {
  if (registrationPromise) return registrationPromise;
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return Promise.resolve(null);
  }
  registrationPromise = navigator.serviceWorker
    .register("/timelog-sw.js")
    .then((reg) => {
      console.log("[sw] registered", reg.scope);
      return reg;
    })
    .catch((err) => {
      console.warn("[sw] registration failed", err);
      return null;
    });
  return registrationPromise as Promise<ServiceWorkerRegistration | null>;
}

export type ReminderKind = "reminder" | "threshold";

export type ShowReminderOptions = {
  title: string;
  body: string;
  sessionId: string;
  kind: ReminderKind;
  thresholdHours?: number;
  /** When true, the notification stays until the user clicks an action. */
  requireInteraction?: boolean;
};

const ACTIONS_REMINDER = [
  { action: "pause", title: "Pause" },
  { action: "stop", title: "Stop" },
];
const ACTIONS_THRESHOLD = [
  { action: "extend", title: "Extend" },
  { action: "stop", title: "Stop" },
];

// Returns true if the actionable notification was shown via the SW.
// Falls back to false (caller should use in-app toast) when SW isn't ready
// or notification permission is missing.
export async function showActionableNotification(
  opts: ShowReminderOptions,
): Promise<boolean> {
  if (typeof Notification === "undefined") {
    console.warn("[sw] no Notification API");
    return false;
  }
  if (Notification.permission !== "granted") {
    console.warn("[sw] notification permission not granted:", Notification.permission);
    return false;
  }
  if (typeof navigator === "undefined" || !navigator.serviceWorker) {
    console.warn("[sw] no serviceWorker on navigator");
    return false;
  }

  let reg: ServiceWorkerRegistration | null = null;
  try {
    reg = (await navigator.serviceWorker.ready) ?? null;
  } catch (err) {
    console.warn("[sw] serviceWorker.ready failed", err);
    return false;
  }
  if (!reg) {
    console.warn("[sw] no SW registration");
    return false;
  }

  const actions = opts.kind === "threshold" ? ACTIONS_THRESHOLD : ACTIONS_REMINDER;

  try {
    await reg.showNotification(opts.title, {
      body: opts.body,
      icon: "/favicon.svg",
      tag: `${opts.kind}:${opts.sessionId}${opts.thresholdHours ? `:${opts.thresholdHours}` : ""}`,
      requireInteraction: opts.requireInteraction ?? true,
      data: {
        sessionId: opts.sessionId,
        kind: opts.kind,
        thresholdHours: opts.thresholdHours ?? null,
      },
      actions,
    } as NotificationOptions & { actions: { action: string; title: string }[] });
    console.log("[sw] showNotification dispatched", opts.kind, opts.sessionId);
    return true;
  } catch (err) {
    console.warn("[sw] showNotification failed", err);
    return false;
  }
}

// Diagnostic: fire an actionable notification immediately (no wait, no DB).
export async function testNotification(): Promise<boolean> {
  return showActionableNotification({
    title: "TimeLog test",
    body: "If you can see this with Pause / Stop buttons, notifications are working.",
    sessionId: "00000000-0000-0000-0000-000000000000",
    kind: "reminder",
  });
}
