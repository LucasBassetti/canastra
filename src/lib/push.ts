import { useConvex, useMutation, useQuery } from "convex/react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import { getToken } from "./session";

/** "unsupported": no notifications here (e.g. Safari on iPhone outside the installed app). */
export type PushState = "unsupported" | "denied" | "off" | "on" | "loading";

const supported = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const parts = (sub: PushSubscription) => {
  const json = sub.toJSON();
  return { endpoint: sub.endpoint, p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" };
};

/** Whether this device gets new-table notices, and a way to turn them on or off. */
export function useTableNotices() {
  const publicKey = useQuery(api.push.publicKey);
  const subscribe = useMutation(api.push.subscribe);
  const unsubscribe = useMutation(api.push.unsubscribe);
  const convex = useConvex();
  const [state, setState] = useState<PushState>("loading");

  useEffect(() => {
    if (!supported()) return setState("unsupported");
    if (Notification.permission === "denied") return setState("denied");
    let cancelled = false;
    void navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (cancelled) return;
        setState(sub && Notification.permission === "granted" ? "on" : "off");
        // Keep the server's copy tied to this player (cheap: it only writes on a change).
        if (sub) void subscribe({ token: getToken(), ...parts(sub) }).catch(() => {});
      })
      .catch(() => !cancelled && setState("unsupported"));
    return () => {
      cancelled = true;
    };
  }, [subscribe]);

  const turnOn = useCallback(async () => {
    const key = publicKey ?? (await convex.query(api.push.publicKey, {}));
    if (!key || !supported()) return setState("unsupported");
    // Must come straight from the tap: iPhone only asks then.
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return setState(permission === "denied" ? "denied" : "off");
    const reg = await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
    await subscribe({ token: getToken(), ...parts(sub) });
    setState("on");
  }, [publicKey, convex, subscribe]);

  const turnOff = useCallback(async () => {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await unsubscribe({ token: getToken(), endpoint: sub.endpoint }).catch(() => {});
      await sub.unsubscribe();
    }
    setState("off");
  }, [unsubscribe]);

  return { state: publicKey === null ? ("unsupported" as const) : state, turnOn, turnOff };
}
