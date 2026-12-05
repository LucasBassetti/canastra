const TOKEN_KEY = "canastra.token";
const NAME_KEY = "canastra.name";

/** Secret device token for anonymous play. Created once per device/browser. */
export function getToken(): string {
  let token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    token = crypto.randomUUID();
    localStorage.setItem(TOKEN_KEY, token);
  }
  return token;
}

export const getSavedName = (): string => localStorage.getItem(NAME_KEY) ?? "";
export const saveName = (name: string) => localStorage.setItem(NAME_KEY, name);
