// TimeLog notification service worker.
// Handles clicks on actionable notifications and relays the chosen action
// back to the open page via postMessage.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("notificationclick", (event) => {
  const data = event.notification.data || {};
  const action = event.action || "ok";
  event.notification.close();

  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      let target = all[0];
      if (!target) {
        target = await self.clients.openWindow("/");
      } else {
        try {
          await target.focus();
        } catch (_e) {
          // ignore
        }
      }
      if (target && "postMessage" in target) {
        target.postMessage({
          type: "timelog-reminder-action",
          sessionId: data.sessionId,
          action,
          kind: data.kind || "reminder",
          thresholdHours: data.thresholdHours ?? null,
        });
      }
    })(),
  );
});
