import { type Card, cardPoints } from "../../../engine/cards";
import { type Arrangement, arrangeMeld, isDirty } from "../../../engine/melds";

export type HandGroup = { cards: Card[]; points: number; dirty: boolean };

/**
 * How good a way of splitting the hand into groups is, compared field by field: most cards in
 * melds (big melds over short ones, even if a wild makes them dirty), then most cards in clean
 * melds, then fewer and longer melds (9-A as one run, not 9-J and Q-A), then most points.
 */
type Score = { total: number; clean: number; groups: number; points: number };
const better = (a: Score, b: Score) =>
  a.total !== b.total
    ? a.total > b.total
    : a.clean !== b.clean
      ? a.clean > b.clean
      : a.groups !== b.groups
        ? a.groups < b.groups
        : a.points > b.points;

/**
 * Melds the player has lined up in their hand, read in their own order: only adjacent cards
 * group, so where they put a 2, a joker or an ace still matters. Among the ways to split the
 * row, the one with the most cards in melds wins (see Score), so 4♦ 5♦ 6♦ 2♦ 8♦ shows as one
 * meld with the 2 as the 7. Two uses of a wild never count, however many cards they add:
 * - a 2 in a run of another suit when it can go in one of its own (10♣ J♣ K♣ A♣ 2♦ 3♦ 4♦);
 * - a wild that only lengthens a run that is clean without it (2♦ 3♦ 4♦ 5♦ JK).
 */
export function detectHandGroups(cards: readonly Card[]): HandGroup[] {
  const n = cards.length;
  const isClean = (from: number, to: number) => {
    const arrangement = from >= 0 && to <= n ? arrangeMeld(cards.slice(from, to)) : null;
    return arrangement !== null && !isDirty(arrangement);
  };
  // 2s that fit a meld of their own suit with the cards next to them.
  const twosAtHome = new Set<Card>();
  for (let i = 0; i < n; i++) {
    for (let end = i + 3; end <= n; end++) {
      const suit = arrangeMeld(cards.slice(i, end))?.suit;
      if (!suit) continue;
      for (const c of cards.slice(i, end)) if (c.rank === "2" && c.suit === suit) twosAtHome.add(c);
    }
  }
  /** Whether cards[i..end], a dirty meld, spends its wild badly (see above). */
  const wastesWild = (i: number, end: number, arrangement: Arrangement) => {
    const wild = arrangement.slots.find((s) => s.isWild)?.card;
    if (!wild) return false;
    if (wild.suit !== arrangement.suit && twosAtHome.has(wild)) return true;
    // At an edge of the row: is the rest clean, alone or with the card on its other side?
    if (cards[end - 1] === wild) return isClean(i, end - 1) || isClean(i - 1, end - 1);
    if (cards[i] === wild) return isClean(i + 1, end) || isClean(i + 1, end + 1);
    return false;
  };
  // best[i]: best split of cards[i..]; next[i]: the group starting at i (or null to skip card i).
  const best: Score[] = Array.from({ length: n + 1 }, () => ({ total: 0, clean: 0, groups: 0, points: 0 }));
  const choice: Array<HandGroup | null> = Array.from({ length: n }, () => null);

  for (let i = n - 1; i >= 0; i--) {
    let top = best[i + 1] as Score; // skip card i
    let pick: HandGroup | null = null;
    for (let end = i + 3; end <= n; end++) {
      const slice = cards.slice(i, end);
      const arrangement = arrangeMeld(slice);
      if (!arrangement || wastesWild(i, end, arrangement)) continue;
      const dirty = isDirty(arrangement);
      const points = slice.reduce((sum, c) => sum + cardPoints(c), 0);
      const rest = best[end] as Score;
      const score = {
        total: rest.total + slice.length,
        clean: rest.clean + (dirty ? 0 : slice.length),
        groups: rest.groups + 1,
        points: rest.points + points,
      };
      if (better(score, top)) {
        top = score;
        pick = { cards: slice, points, dirty };
      }
    }
    best[i] = top;
    choice[i] = pick;
  }

  const groups: HandGroup[] = [];
  let i = 0;
  while (i < n) {
    const group = choice[i];
    if (group) {
      groups.push(group);
      i += group.cards.length;
    } else {
      i++;
    }
  }
  return groups;
}
