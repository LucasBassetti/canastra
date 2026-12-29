import { type Card, cardPoints, locksDiscardPile } from "../engine/cards";
import { arrangeMeld, isDirty } from "../engine/melds";
import { resolveTakeDiscardPile } from "../engine/plays";
import type { Play } from "../engine/types";
import type { PlayerView } from "../engine/view";
import { keepAfterTake, planTake } from "./index";
import { bestOpeningMelds, cleanestOpeningMelds } from "./opening";
import { findCleanRuns } from "./runs";

/**
 * The bot lays every meld it can when opening through the pile. For a person's suggestion,
 * keep the meld with the pile's card plus only the extra melds needed to reach the minimum
 * (highest points first); the rest stays in hand for them to decide.
 */
function trimToOpening(view: PlayerView, plays: Play[], top: Card): Play[] {
  if (view.opened[view.team] || plays.length <= 1) return plays;
  const cardsOf = (play: Play) =>
    play.cardIds.map((id) => [...view.hand, top].find((c) => c.id === id) as Card);
  const withTop = plays.find((p) => p.cardIds.includes(top.id));
  if (!withTop) return plays;
  const extras = plays.filter((p) => p !== withTop).sort((a, b) => points(cardsOf(b)) - points(cardsOf(a)));
  const need = view.openingMinimum[view.team];
  const chosen = [withTop];
  let total = points(cardsOf(withTop));
  for (const extra of extras) {
    if (total >= need) break;
    chosen.push(extra);
    total += points(cardsOf(extra));
  }
  let n = 0;
  const ok = resolveTakeDiscardPile(
    {
      hand: view.hand,
      melds: view.melds[view.team],
      opened: false,
      openingMinimum: need,
      newMeldId: () => `s${n++}`,
    },
    view.discardPile,
    chosen,
  ).ok;
  return ok ? chosen : plays;
}

/** What the top of the discard pile means for this player right now. */
export type TakeAnalysis =
  | { kind: "empty" }
  | { kind: "locked" }
  /** Doesn't make a clean meld with our hand or table. */
  | { kind: "noFit" }
  /** Makes a clean meld, but the team hasn't opened and the hand can't reach the minimum. */
  | { kind: "needsPoints"; have: number; need: number }
  /** Makes a clean meld but taking now would break another rule (e.g. hand too small). */
  | { kind: "blocked" }
  /** Can be taken; `plays` is a ready-made legal way to do it. */
  | { kind: "fits"; plays: Play[] };

const points = (cards: readonly Card[]) => cards.reduce((sum, c) => sum + cardPoints(c), 0);

export function analyzeTake(view: PlayerView): TakeAnalysis {
  const top = view.discardPile.at(-1);
  if (!top) return { kind: "empty" };
  if (locksDiscardPile(top)) return { kind: "locked" };

  const opened = view.opened[view.team];
  const withTop = findCleanRuns([top, ...view.hand]).find((run) => run.includes(top)) ?? [];
  const extendsOurs =
    opened &&
    view.melds[view.team].some((meld) => {
      if (isDirty(meld) || meld.suit !== top.suit) return false;
      const arrangement = arrangeMeld([...meld.slots.map((s) => s.card), top]);
      return arrangement !== null && !isDirty(arrangement);
    });
  if (withTop.length === 0 && !extendsOurs) return { kind: "noFit" };

  // Opening through the pile: suggest the cleanest way to reach the minimum (clean melds,
  // then dirty ones that can still turn clean, then other dirty ones).
  if (!opened && withTop.length > 0) {
    const rest = view.hand.filter((c) => !withTop.includes(c));
    const need = view.openingMinimum[view.team] - points(withTop);
    const cleanest = cleanestOpeningMelds(rest, keepAfterTake(view), need, withTop.length >= 7);
    if (cleanest) {
      const plays: Play[] = [{ type: "newMeld", cardIds: withTop.map((c) => c.id) }, ...cleanest.plays];
      let n = 0;
      const legal = resolveTakeDiscardPile(
        {
          hand: view.hand,
          melds: view.melds[view.team],
          opened: false,
          openingMinimum: view.openingMinimum[view.team],
          newMeldId: () => `s${n++}`,
        },
        view.discardPile,
        plays,
      ).ok;
      if (legal) return { kind: "fits", plays };
    }
  }

  const plays = planTake(view, top);
  if (plays) return { kind: "fits", plays: trimToOpening(view, plays, top) };
  if (opened) return { kind: "blocked" };

  // Best opening we could reach: the run with the top card plus the best melds left in hand.
  const rest = view.hand.filter((c) => !withTop.includes(c));
  const have = points(withTop) + bestOpeningMelds(rest, keepAfterTake(view), withTop.length >= 7).points;
  const need = view.openingMinimum[view.team];
  return have < need ? { kind: "needsPoints", have, need } : { kind: "blocked" };
}

/**
 * The most points this hand can open with now: from the hand alone, or through the pile when
 * its top card makes a clean run with it. Null once the team has opened.
 */
export function maxOpeningPoints(view: PlayerView, canTakePile: boolean): number | null {
  const { hand } = view;
  if (view.opened[view.team]) return null;
  const fromHand = bestOpeningMelds(hand, 2).points;
  const top = view.discardPile.at(-1);
  if (!canTakePile || !top || locksDiscardPile(top)) return fromHand;
  const withTop = findCleanRuns([top, ...hand]).find((run) => run.includes(top));
  if (!withTop) return fromHand;
  const rest = hand.filter((c) => !withTop.includes(c));
  const best = bestOpeningMelds(rest, keepAfterTake(view), withTop.length >= 7).points;
  return Math.max(fromHand, points(withTop) + best);
}
