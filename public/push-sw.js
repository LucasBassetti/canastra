// Loaded by the service worker (vite.config.ts, workbox.importScripts): new-table notices.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: event.data ? event.data.text() : "Canastra" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Canastra", {
      body: data.body || "",
      icon: "/pwa-192x192.png",
      badge: "/pwa-64x64.png",
      tag: data.tag,
      data: { url: data.url || "/" },
    }),
  );
});

// Tapping it opens the table in the app: an open window navigates there, else a new one opens.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows[0];
      if (open) return open.focus().then((w) => w.navigate(url));
      return self.clients.openWindow(url);
    }),
  );
});
