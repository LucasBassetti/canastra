// Chrome/Android fire `beforeinstallprompt` once, early. Keep it so a button can show it later.
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferred = e as InstallPromptEvent;
  for (const l of listeners) l();
});
window.addEventListener("appinstalled", () => {
  deferred = null;
  for (const l of listeners) l();
});

export const canPromptInstall = () => deferred !== null;

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  await deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  return outcome === "accepted";
}

export function onInstallAvailabilityChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

/**
 * iPhone browsers other than Safari (Chrome, Firefox, the WhatsApp/Instagram/Facebook in-app
 * browsers) can't add the site to the home screen the usual way.
 */
export const isIOSOtherBrowser = () =>
  isIOS() && /CriOS|FxiOS|EdgiOS|OPiOS|FBAN|FBAV|Instagram|Line\/|GSA\//i.test(navigator.userAgent);
