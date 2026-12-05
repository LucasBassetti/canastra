import { useState } from "react";
import type { Card, CardId } from "../../../engine/cards";
import { sortHand } from "./sortHand";

/**
 * The player's arrangement of their hand. Until they drag a card it stays sorted by suit
 * (new cards land in place). After a drag their order is kept: cards laid down this turn keep
 * their slot in case of "Desfazer", and new cards join the other cards of their suit.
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
  for (const card of sortHand(hand.filter((c) => !manual.includes(c.id)))) {
    // Plain loop instead of findLastIndex, which older iPhones don't have.
    let lastSameSuit = -1;
    cards.forEach((c, i) => {
      if (c.suit === card.suit) lastSameSuit = i;
    });
    cards.splice(lastSameSuit === -1 ? cards.length : lastSameSuit + 1, 0, card);
  }
  return { cards, reorder, organize };
}
