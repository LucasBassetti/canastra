import { type Card, type CardId, SUITED_RANKS, type Suit } from "../../../engine/cards";

// Alternate colors so neighbouring suits are easy to tell apart.
const SUIT_ORDER: Record<Suit, number> = { S: 0, H: 1, C: 2, D: 3 };
const JOKER_ORDER = 4;
/** Rank position of an Ace placed after the King. */
const HIGH_ACE = SUITED_RANKS.length;

/**
 * Aces that belong after the King in this hand. An Ace goes high when its suit has more of
 * K and Q than of 2 and 3 (it would join Q-K-A rather than A-2-3), e.g. a King and no 2 or 3.
 * With two Aces and cards on both ends, one goes low and the other high.
 */
function highAces(hand: readonly Card[]): Set<CardId> {
  const high = new Set<CardId>();
  for (const suit of Object.keys(SUIT_ORDER) as Suit[]) {
    const ofSuit = hand.filter((c) => c.suit === suit);
    const aces = ofSuit.filter((c) => c.rank === "A").sort((a, b) => a.id.localeCompare(b.id));
    if (aces.length === 0) continue;
    const low = ofSuit.filter((c) => c.rank === "2" || c.rank === "3").length;
    const top = ofSuit.filter((c) => c.rank === "K" || c.rank === "Q").length;
    if (aces.length > 1 && low > 0 && top > 0) high.add((aces[1] as Card).id);
    else if (top > low) for (const ace of aces) high.add(ace.id);
  }
  return high;
}

/**
 * The sort position of each card in this hand: suit (♠ ♥ ♣ ♦, jokers last), then rank with the
 * Ace low unless it belongs after the King (see highAces).
 */
export function handSortKey(hand: readonly Card[]): (card: Card) => number {
  const high = highAces(hand);
  return (card) => {
    const suit = card.suit === null ? JOKER_ORDER : SUIT_ORDER[card.suit];
    const rank = card.rank === "JOKER" ? 0 : high.has(card.id) ? HIGH_ACE : SUITED_RANKS.indexOf(card.rank);
    return suit * 100 + rank;
  };
}

/** Groups by suit (♠ ♥ ♣ ♦), ascending rank; jokers last. Aces sit low or after the King. */
export function sortHand(cards: readonly Card[]): Card[] {
  const key = handSortKey(cards);
  return [...cards].sort((a, b) => key(a) - key(b) || a.id.localeCompare(b.id));
}
