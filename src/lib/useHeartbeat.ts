import { useMutation } from "convex/react";
import { useEffect } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { getToken } from "./session";

const INTERVAL_MS = 20_000;

/** Tells the server this player is still at the table (and takes the seat back from a bot). */
export function useHeartbeat(gameId: Id<"games">) {
  const beat = useMutation(api.games.heartbeat);
  useEffect(() => {
    const send = () => {
      if (document.visibilityState === "visible") void beat({ token: getToken(), gameId }).catch(() => {});
    };
    send();
    const timer = setInterval(send, INTERVAL_MS);
    document.addEventListener("visibilitychange", send);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", send);
    };
  }, [beat, gameId]);
}
