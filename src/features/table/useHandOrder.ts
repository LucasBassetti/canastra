import { useState } from "react";
import type { Card, CardId } from "../../../engine/cards";
import { handSortKey, sortHand } from "./sortHand";

/**
 * The player's arrangement of their hand. Until they drag a card it stays sorted by suit
 * (new cards land in place). After a drag their order is kept: cards laid down this turn keep
 * their slot in case of "Desfazer", and new cards slot in by rank among the cards of their suit.
 * `resetKey` (e.g. the round number) starts again from the sorted order.
 */
export function useHandOrder(hand: readonly Card[], resetKey: string | number) {
  const [state, setState] = useState<{ key: string | number; order: CardId[] | null }>({
    key: resetKey,
    order: null,
  });
  const manual = state.key === resetKey ? state.order : null;

  const reorder = (visibleIds: CardId[]) => {
    const hidden = (manual ?? []).filter((id) => !visibleIds.includes(id));
    setState({ key: resetKey, order: [...visibleIds, ...hidden] });
  };
  const organize = () => setState({ key: resetKey, order: null });

  if (manual === null) return { cards: sortHand(hand), reorder, organize };

  const present = new Map(hand.map((c) => [c.id, c]));
  const cards = manual.filter((id) => present.has(id)).map((id) => present.get(id) as Card);
  // New cards (a draw, or the whole discard pile) go in rank order among their suit: before the
  // first card of the suit that sorts after them, else after the suit's last card.
  const key = handSortKey(hand);
  for (const card of sortHand(hand.filter((c) => !manual.includes(c.id)))) {
    const k = key(card);
    let before = -1;
    let lastSameSuit = -1;
    // Plain loop instead of findIndex/findLastIndex, which older iPhones don't all have.
    cards.forEach((c, i) => {
      if (c.suit !== card.suit) return;
      lastSameSuit = i;
      if (before === -1 && key(c) > k) before = i;
    });
    const at = before !== -1 ? before : lastSameSuit === -1 ? cards.length : lastSameSuit + 1;
    cards.splice(at, 0, card);
  }
  return { cards, reorder, organize };
}
