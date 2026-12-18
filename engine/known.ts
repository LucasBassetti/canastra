import type { Card } from "./cards";
import type { GameEvent } from "./types";

/**
 * Cards each seat took from the discard pile this round and still holds. Everyone saw them go,
 * so it's public knowledge; bots use it to avoid feeding a player the pile.
 */
export type KnownHands = [Card[], Card[], Card[], Card[]];

export const noKnownHands = (): KnownHands => [[], [], [], []];

/** Applies a round's new events: a pile take adds its cards, melds and discards remove them. */
export function updateKnown(known: KnownHands, events: readonly GameEvent[]): KnownHands {
  const out = known.map((cards) => [...cards]) as KnownHands;
  const drop = (seat: number, gone: readonly Card[]) => {
    const ids = new Set(gone.map((c) => c.id));
    out[seat] = (out[seat] ?? []).filter((c) => !ids.has(c.id));
  };
  for (const event of events) {
    if (event.type === "tookDiscardPile") out[event.seat] = [...(out[event.seat] ?? []), ...event.cards];
    if (event.type === "laidDown" || event.type === "extended") drop(event.seat, event.cards);
    if (event.type === "discarded") drop(event.seat, [event.card]);
  }
  return out;
}
