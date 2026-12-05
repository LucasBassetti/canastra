import { type Card, SUITED_RANKS, type Suit } from "../../../engine/cards";

// Alternate colors so neighbouring suits are easy to tell apart.
const SUIT_ORDER: Record<Suit, number> = { S: 0, H: 1, C: 2, D: 3 };
const JOKER_ORDER = 4;

function rankIndex(card: Card): number {
  return card.rank === "JOKER" ? 0 : SUITED_RANKS.indexOf(card.rank);
}

/** Groups by suit (♠ ♥ ♣ ♦), ascending rank with Ace low; jokers last. */
export function sortHand(cards: readonly Card[]): Card[] {
  return [...cards].sort((a, b) => {
    const suitA = a.suit === null ? JOKER_ORDER : SUIT_ORDER[a.suit];
    const suitB = b.suit === null ? JOKER_ORDER : SUIT_ORDER[b.suit];
    return suitA - suitB || rankIndex(a) - rankIndex(b) || a.id.localeCompare(b.id);
  });
}
