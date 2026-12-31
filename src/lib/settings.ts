const AUTO_ZOOM_KEY = "canastra.autoZoom";

/** Whether the table enlarges melds by itself (menu option, off until turned on). Per device. */
export const getAutoZoom = (): boolean => localStorage.getItem(AUTO_ZOOM_KEY) === "1";

export function saveAutoZoom(on: boolean) {
  if (on) localStorage.setItem(AUTO_ZOOM_KEY, "1");
  else localStorage.removeItem(AUTO_ZOOM_KEY);
}
