import { type Card, cardPoints, type Suit } from "./cards";

export const MIN_MELD_LENGTH = 3;
export const CANASTA_LENGTH = 7;
/** A low (1) up to A high (14). */
export const MAX_POSITION = 14;
export const CLEAN_CANASTA_BONUS = 500;
export const DIRTY_CANASTA_BONUS = 250;

export type MeldSlot = {
  card: Card;
  /** 1 = Ace low, 2..13 = rank, 14 = Ace high. */
  position: number;
  isWild: boolean;
};

export type Meld = {
  id: string;
  suit: Suit;
  /** Ordered by position, contiguous. */
  slots: MeldSlot[];
};

export type Arrangement = Pick<Meld, "suit" | "slots">;

const FIXED_POSITION: Record<string, number> = {
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  "10": 10,
  J: 11,
  Q: 12,
  K: 13,
};

type Choice = { card: Card; options: Array<{ position: number | null }> };

/**
 * Finds the best valid run for a set of cards (REGRAS.md §4), or null.
 * A run is same-suit, contiguous, ≥3 cards, ≤1 wild, ≥2 naturals, no wrap-around.
 * A 2 in its natural slot of the run's suit is not a wild. Clean arrangements win;
 * otherwise a lone wild that fills no gap goes on the high end when possible, except a 2 of
 * the run's suit, which goes on the low end (it can turn natural there later).
 * With `keepDirty`, only arrangements that keep a wild are accepted (used for dirty canastas).
 */
export function arrangeMeld(
  cards: readonly Card[],
  options: { keepDirty?: boolean } = {},
): Arrangement | null {
  if (cards.length < MIN_MELD_LENGTH || cards.length > MAX_POSITION) return null;

  const fixedNaturals = cards.filter((c) => c.rank !== "JOKER" && c.rank !== "2");
  const suits = new Set(fixedNaturals.map((c) => c.suit));
  if (suits.size !== 1) return null;
  const suit = fixedNaturals[0]?.suit;
  if (!suit) return null;

  // Each card gets a list of possible positions; null means "acts as wild".
  const choices: Choice[] = cards.map((card) => {
    if (card.rank === "JOKER") return { card, options: [{ position: null }] };
    if (card.rank === "2") {
      return {
        card,
        options: card.suit === suit ? [{ position: 2 }, { position: null }] : [{ position: null }],
      };
    }
    if (card.suit !== suit) return { card, options: [] };
    if (card.rank === "A") return { card, options: [{ position: 1 }, { position: 14 }] };
    return { card, options: [{ position: FIXED_POSITION[card.rank] as number }] };
  });
  if (choices.some((c) => c.options.length === 0)) return null;

  let best: Arrangement | null = null;
  let bestWilds = Number.POSITIVE_INFINITY;

  const assign = (index: number, picked: Array<number | null>) => {
    if (index === choices.length) {
      const result = evaluate(choices, picked, suit);
      // A dirty canasta stays dirty: its 2 can't turn natural again (REGRAS §4.2).
      if (result && result.wilds < bestWilds && !(options.keepDirty && result.wilds === 0)) {
        best = result.arrangement;
        bestWilds = result.wilds;
      }
      return;
    }
    for (const option of (choices[index] as Choice).options) {
      picked.push(option.position);
      assign(index + 1, picked);
      picked.pop();
    }
  };
  assign(0, []);
  return best;
}

function evaluate(
  choices: Choice[],
  picked: Array<number | null>,
  suit: Suit,
): { arrangement: Arrangement; wilds: number } | null {
  const naturals: MeldSlot[] = [];
  const wilds: Card[] = [];
  choices.forEach((choice, i) => {
    const position = picked[i];
    if (position === null || position === undefined) wilds.push(choice.card);
    else naturals.push({ card: choice.card, position, isWild: false });
  });

  if (wilds.length > 1 || naturals.length < 2) return null;
  naturals.sort((a, b) => a.position - b.position);
  for (let i = 1; i < naturals.length; i++) {
    if ((naturals[i] as MeldSlot).position === (naturals[i - 1] as MeldSlot).position) return null;
  }

  const min = (naturals[0] as MeldSlot).position;
  const max = (naturals.at(-1) as MeldSlot).position;
  const gaps = max - min + 1 - naturals.length;
  if (gaps > wilds.length) return null;

  const slots = [...naturals];
  const wild = wilds[0];
  if (wild) {
    let position: number;
    if (gaps === 1) {
      position = min;
      while (slots.some((s) => s.position === position)) position++;
    } else {
      // A 2 of the run's own suit sits on the low end when it can: the card that fills that
      // slot later lets the 2 drop back to its natural place and clean the meld.
      const sameSuitTwo = wild.rank === "2" && wild.suit === suit;
      const ends = sameSuitTwo ? [min - 1, max + 1] : [max + 1, min - 1];
      // Slot 2 would make a same-suit 2 natural, so it can't hold it as a wild.
      const end = ends.find((p) => p >= 1 && p <= MAX_POSITION && !(sameSuitTwo && p === 2));
      if (end === undefined) return null;
      position = end;
    }
    slots.push({ card: wild, position, isWild: true });
    slots.sort((a, b) => a.position - b.position);
  }

  return { arrangement: { suit, slots }, wilds: wilds.length };
}

export const meldCards = (meld: Pick<Meld, "slots">): Card[] => meld.slots.map((s) => s.card);
export const isDirty = (meld: Pick<Meld, "slots">): boolean => meld.slots.some((s) => s.isWild);
export const isCanasta = (meld: Pick<Meld, "slots">): boolean => meld.slots.length >= CANASTA_LENGTH;
export const isCleanCanasta = (meld: Pick<Meld, "slots">): boolean => isCanasta(meld) && !isDirty(meld);

/** Canasta bonus for a meld: +500 clean, +250 dirty, 0 otherwise. */
export function canastaBonus(meld: Pick<Meld, "slots">): number {
  if (!isCanasta(meld)) return 0;
  return isDirty(meld) ? DIRTY_CANASTA_BONUS : CLEAN_CANASTA_BONUS;
}

/** Card values plus canasta bonus (REGRAS.md §4.1, §8). */
export function meldPoints(meld: Pick<Meld, "slots">): number {
  return meld.slots.reduce((sum, s) => sum + cardPoints(s.card), 0) + canastaBonus(meld);
}
