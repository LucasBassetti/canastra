import { type Card, cardPoints, SUITS, type Suit } from "../engine/cards";
import { arrangeMeld, isCanasta, isDirty, type Meld } from "../engine/melds";

export const isWildCard = (card: Card): boolean => card.rank === "JOKER" || card.rank === "2";

const POSITION: Record<string, number> = {
  "2": 2,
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

/** Positions a natural card can take in a run of its suit. */
export function positionsOf(card: Card): number[] {
  if (card.rank === "JOKER") return [];
  if (card.rank === "A") return [1, 14];
  return [POSITION[card.rank] as number];
}

const sum = (cards: readonly Card[]) => cards.reduce((s, c) => s + cardPoints(c), 0);

/**
 * Longest clean runs available in a hand, per suit. Each card is used at most once.
 * When both copies of a card are present, the one listed first is used, so callers put a
 * card that must be in the run (the discard pile's top) first.
 * Returns card groups that `arrangeMeld` accepts as clean.
 */
export function findCleanRuns(hand: readonly Card[]): Card[][] {
  const runs: Card[][] = [];
  for (const suit of SUITS) {
    runs.push(
      ...cleanRunsForSuit(
        hand.filter((c) => c.suit === suit && c.rank !== "JOKER"),
        suit,
      ),
    );
  }
  return runs;
}

function cleanRunsForSuit(cards: Card[], _suit: Suit): Card[][] {
  const aces = cards.filter((c) => c.rank === "A");
  const others = cards.filter((c) => c.rank !== "A");
  let best: Card[][] = [];
  let bestCount = -1;

  // Try every way of placing up to two aces at the low/high end (with two copies of the ace,
  // either one can be the high one).
  const modes: Array<Array<1 | 14>> =
    aces.length === 0 ? [[]] : aces.length === 1 ? [[1], [14]] : [[1, 14], [14, 1], [1], [14]];
  // The card listed first (the pile's top, when callers pass it first) wins ties, so a run that
  // could use either copy of a card uses that one.
  const first = cards[0];
  let bestHasFirst = false;
  for (const mode of modes) {
    const byPosition = new Map<number, Card>();
    for (const card of others) {
      const [p] = positionsOf(card);
      if (p !== undefined && !byPosition.has(p)) byPosition.set(p, card);
    }
    mode.forEach((p, i) => {
      const ace = aces[i];
      if (ace) byPosition.set(p, ace);
    });

    const runs: Card[][] = [];
    let current: Card[] = [];
    for (let p = 1; p <= 15; p++) {
      const card = byPosition.get(p);
      if (card) current.push(card);
      else {
        if (current.length >= 3) runs.push(current);
        current = [];
      }
    }
    const valid = runs.filter((r) => {
      const m = arrangeMeld(r);
      return m !== null && !isDirty(m);
    });
    const count = valid.reduce((n, r) => n + r.length, 0);
    const hasFirst = first !== undefined && valid.some((r) => r.includes(first));
    if (count > bestCount || (count === bestCount && hasFirst && !bestHasFirst)) {
      best = valid;
      bestCount = count;
      bestHasFirst = hasFirst;
    }
  }
  return best;
}

/**
 * Every clean run of three cards or more the hand can make, including pieces of longer ones.
 * When both copies of a card are present, the one listed first is used, as in `findCleanRuns`.
 */
export function cleanRunWindows(hand: readonly Card[]): Card[][] {
  const runs: Card[][] = [];
  for (const suit of SUITS) {
    const at = new Map<number, Card>();
    for (const c of hand) if (c.suit === suit) for (const p of positionsOf(c)) if (!at.has(p)) at.set(p, c);
    for (let from = 1; from <= 12; from++) {
      const run: Card[] = [];
      for (let p = from; at.has(p); p++) {
        run.push(at.get(p) as Card);
        // A run from ace to ace would use the same one twice.
        if (run.length >= 3 && new Set(run).size === run.length) runs.push([...run]);
      }
    }
  }
  return runs;
}

/**
 * Every dirty run one wild can make with the naturals of a suit (two or more naturals plus the
 * wild, filling a gap or sitting at an end). A 2 counts as a natural in its own slot
 * (A♥ 2♥ + wild), never as a second wild.
 */
export function allDirtyRuns(naturals: readonly Card[], wild: Card): Card[][] {
  const runs: Card[][] = [];
  for (const suit of SUITS) {
    const suited = naturals.filter((c) => c.suit === suit && c.rank !== "JOKER" && c !== wild);
    if (suited.length < 2) continue;
    // Contiguous windows of the sorted unique positions; arrangeMeld decides what's valid.
    const unique = new Map<number, Card>();
    for (const c of suited) for (const p of positionsOf(c)) if (!unique.has(p)) unique.set(p, c);
    const positions = [...unique.keys()].sort((a, b) => a - b);
    for (let i = 0; i < positions.length; i++) {
      for (let j = i + 1; j < positions.length; j++) {
        const window = positions.slice(i, j + 1);
        const cards = [...new Set(window.map((p) => unique.get(p) as Card))];
        if (cards.length !== window.length) continue; // same ace used twice
        const candidate = [...cards, wild];
        if (arrangeMeld(candidate)) runs.push(candidate);
      }
    }
  }
  return runs;
}

/** Best dirty run one wild unlocks: the longest, then the one worth the most points. */
export function findDirtyRun(naturals: readonly Card[], wild: Card): Card[] | null {
  let best: Card[] | null = null;
  for (const run of allDirtyRuns(naturals, wild)) {
    if (!best || run.length > best.length || (run.length === best.length && sum(run) > sum(best))) best = run;
  }
  return best;
}

/** Natural hand cards that extend a meld without adding a wild to it. */
export function naturalExtensions(meld: Meld, hand: readonly Card[]): Card[] {
  const added: Card[] = [];
  const wasDirty = isDirty(meld);
  let changed = true;
  while (changed) {
    changed = false;
    for (const card of hand) {
      if (card.rank === "JOKER" || added.includes(card)) continue;
      if (card.suit !== meld.suit) continue;
      const arrangement = arrangeMeld([...meld.slots.map((s) => s.card), ...added, card], {
        keepDirty: isCanasta(meld) && wasDirty,
      });
      if (!arrangement) continue;
      const wilds = arrangement.slots.filter((s) => s.isWild).length;
      if (wilds > (wasDirty ? 1 : 0)) continue;
      added.push(card);
      changed = true;
    }
  }
  return added;
}

/**
 * For a dirty meld whose only wild is a 2 of its own suit: how many natural cards are still
 * missing before that 2 can go back to its own spot and the meld turns clean (2♣ 4♣ 5♣ 6♣ 7♣
 * needs the 3♣: 1). Null for any other meld, or a canasta (a dirty canasta stays dirty).
 */
export function cardsToClean(cards: readonly Card[], suit: Suit | null): number | null {
  if (suit === null || cards.length >= 7) return null;
  const wilds = cards.filter(isWildCard);
  if (wilds.length !== 1 || wilds[0]?.rank !== "2" || wilds[0].suit !== suit) return null;
  const naturals = cards.filter((c) => !isWildCard(c));
  if (naturals.some((c) => c.suit !== suit)) return null;
  // With the 2 in its own spot the run is A-2-3… or 2-3…: every rank from 3 up to the top one.
  const positions = new Set(naturals.map((c) => (c.rank === "A" ? 1 : (POSITION[c.rank] as number))));
  const top = Math.max(...positions);
  let missing = 0;
  for (let p = 3; p <= top; p++) if (!positions.has(p)) missing++;
  return missing;
}
