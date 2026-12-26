import { type Card, cardPoints } from "../../../engine/cards";
import { arrangeMeld, isDirty } from "../../../engine/melds";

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
 * meld with the 2 as the 7, and a 2 that completes a clean run of its suit (2♠ 3♠ 4♠) isn't
 * spent as a wild on the run before it (J♣ Q♣ K♣ 2♠).
 */
export function detectHandGroups(cards: readonly Card[]): HandGroup[] {
  const n = cards.length;
  // best[i]: best split of cards[i..]; next[i]: the group starting at i (or null to skip card i).
  const best: Score[] = Array.from({ length: n + 1 }, () => ({ total: 0, clean: 0, groups: 0, points: 0 }));
  const choice: Array<HandGroup | null> = Array.from({ length: n }, () => null);

  for (let i = n - 1; i >= 0; i--) {
    let top = best[i + 1] as Score; // skip card i
    let pick: HandGroup | null = null;
    for (let end = i + 3; end <= n; end++) {
      const slice = cards.slice(i, end);
      const arrangement = arrangeMeld(slice);
      if (!arrangement) continue;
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
