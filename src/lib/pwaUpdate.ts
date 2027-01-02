import { registerSW } from "virtual:pwa-register";

const CHECK_EVERY_MS = 30 * 60 * 1000;

/**
 * Registers the service worker and looks for a new version whenever the app comes back to the
 * front. A home-screen app on iPhone is often resumed rather than relaunched, and the browser
 * only checks for updates on a fresh launch.
 */
export function startPwaUpdates() {
  registerSW({
    immediate: true,
    onNeedReload() {
      // The updated worker already controls the next page load. Don't wipe a staged
      // play or disconnect voice if the player is still at the table.
      if (!window.location.pathname.startsWith("/jogo/")) window.location.reload();
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => {
        if (navigator.onLine) void registration.update().catch(() => {});
      };
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") check();
      });
      setInterval(check, CHECK_EVERY_MS);
    },
  });
}
