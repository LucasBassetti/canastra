import { useMutation, useQuery } from "convex/react";
import { useEffect, useRef } from "react";
import { api } from "../../convex/_generated/api";
import { getSavedName, getToken } from "./session";

/**
 * The device remembers its name, but the server may not know it (a fresh backend, or data that
 * was cleared). When that happens, register the device again with the saved name, so a player
 * who already typed their name never gets stuck.
 */
export function useEnsurePlayer() {
  const me = useQuery(api.players.me, { token: getToken() });
  const upsert = useMutation(api.players.upsert);
  const tried = useRef(false);

  useEffect(() => {
    if (me !== null || tried.current) return;
    const name = getSavedName();
    if (!name) return;
    tried.current = true;
    void upsert({ token: getToken(), name }).catch(() => {
      tried.current = false;
    });
  }, [me, upsert]);
}
