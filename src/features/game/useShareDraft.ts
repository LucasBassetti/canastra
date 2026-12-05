import { useMutation } from "convex/react";
import { useEffect, useRef } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type { Play } from "../../../engine/types";
import type { PlayerView } from "../../../engine/view";
import { getToken } from "../../lib/session";

const DEBOUNCE_MS = 250;

/** Sends the melds being laid down to the server so the table sees them live. */
export function useShareDraft(gameId: Id<"games">, view: PlayerView, plays: Play[]) {
  const setDraft = useMutation(api.games.setDraft);
  const lastSent = useRef("[]");
  const key = JSON.stringify(plays);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` is the serialized plays
  useEffect(() => {
    if (key === lastSent.current) return;
    const timer = setTimeout(() => {
      lastSent.current = key;
      void setDraft({ token: getToken(), gameId, version: view.version, plays }).catch(() => {});
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [key, view.version, gameId, setDraft]);

  // A new server version clears drafts there; start from scratch here too.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on version change by design
  useEffect(() => {
    lastSent.current = "[]";
  }, [view.version]);
}
