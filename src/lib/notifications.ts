import { registerNotificationSw } from "./sw";

const ASK_KEY = "timelog.notif.asked";

export function hasAskedForNotificationPermission() {
  return localStorage.getItem(ASK_KEY) === "1";
}

export async function maybeRequestNotificationPermission() {
  if (typeof Notification === "undefined") return;
  if (Notification.permission === "default" && !hasAskedForNotificationPermission()) {
    try {
      await Notification.requestPermission();
    } catch {
      // ignore — denials and errors are fine
    }
    localStorage.setItem(ASK_KEY, "1");
  }
  if (Notification.permission === "granted") {
    void registerNotificationSw();
  }
}

export function showBrowserNotification(title: string, body: string) {
  if (typeof Notification === "undefined") return;
  if (Notification.permission !== "granted") return;
  try {
    new Notification(title, { body });
  } catch {
    // ignore
  }
}
