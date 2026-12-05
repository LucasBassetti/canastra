export const SUITS = ["S", "H", "D", "C"] as const;
export type Suit = (typeof SUITS)[number];

export const SUITED_RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;
export type SuitedRank = (typeof SUITED_RANKS)[number];
export type Rank = SuitedRank | "JOKER";

/** Stable id, e.g. "H7a" / "H7b" for the two 7 of hearts, "JK1" / "JK2" for the jokers. */
export type CardId = string;

export type Card = {
  id: CardId;
  rank: Rank;
  /** null only for jokers. */
  suit: Suit | null;
};

const DECK_COPIES = ["a", "b"] as const;
const JOKER_COUNT = 2;

/** Two standard decks plus two jokers (coringões): 106 cards, unshuffled. */
export function createDeck(): Card[] {
  const cards: Card[] = [];
  for (const copy of DECK_COPIES) {
    for (const suit of SUITS) {
      for (const rank of SUITED_RANKS) {
        cards.push({ id: `${suit}${rank}${copy}`, rank, suit });
      }
    }
  }
  for (let i = 1; i <= JOKER_COUNT; i++) {
    cards.push({ id: `JK${i}`, rank: "JOKER", suit: null });
  }
  return cards;
}

/** Point value of a card (REGRAS.md §3.1). Same value on the table and in hand. */
export function cardPoints(card: Card): number {
  switch (card.rank) {
    case "JOKER":
      return 20;
    case "A":
      return 15;
    case "2":
    case "8":
    case "9":
    case "10":
    case "J":
    case "Q":
    case "K":
      return 10;
    default:
      return 5;
  }
}

export function isRed(card: Card): boolean {
  return card.suit === "H" || card.suit === "D";
}

export function isJoker(card: Card): boolean {
  return card.rank === "JOKER";
}

/** A 2, a joker or a black 3 on top locks the discard pile (REGRAS.md §6.2). */
export function locksDiscardPile(card: Card): boolean {
  return (
    card.rank === "2" ||
    card.rank === "JOKER" ||
    (card.rank === "3" && (card.suit === "S" || card.suit === "C"))
  );
}

const ID_PATTERN = /^([SHDC])(A|10|[2-9]|J|Q|K)([ab])$/;

/** Inverse of the id scheme used by createDeck. Throws on unknown ids. */
export function cardFromId(id: CardId): Card {
  if (/^JK[12]$/.test(id)) return { id, rank: "JOKER", suit: null };
  const match = ID_PATTERN.exec(id);
  if (!match) throw new Error(`Unknown card id: ${id}`);
  return { id, rank: match[2] as SuitedRank, suit: match[1] as Suit };
}
