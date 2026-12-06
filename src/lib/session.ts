const TOKEN_KEY = "canastra.token";

/** 128 random bits as hex. getRandomValues works on plain-http LAN URLs too, unlike randomUUID. */
function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
const NAME_KEY = "canastra.name";

/** Secret device token for anonymous play. Created once per device/browser. */
export function getToken(): string {
  let token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    token = randomToken();
    localStorage.setItem(TOKEN_KEY, token);
  }
  return token;
}

export const getSavedName = (): string => localStorage.getItem(NAME_KEY) ?? "";

export function saveName(name: string) {
  localStorage.setItem(NAME_KEY, name);
  keepStorage();
}

/**
 * Asks the browser not to clear this site's storage (name and device token) when space runs low.
 * Installed apps usually get it; elsewhere it's a hint the browser may ignore.
 */
export function keepStorage() {
  void navigator.storage?.persist?.().catch(() => false);
}
