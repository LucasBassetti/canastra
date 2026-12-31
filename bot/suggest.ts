import { locksDiscardPile } from "../engine/cards";
import { arrangeMeld, isDirty } from "../engine/melds";
import type { Play } from "../engine/types";
import type { PlayerView } from "../engine/view";
import { keepAfterTake, planTake } from "./index";
import { mostOpeningPoints } from "./opening";
import { cleanRunWindows } from "./runs";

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

export function analyzeTake(view: PlayerView): TakeAnalysis {
  const top = view.discardPile.at(-1);
  if (!top) return { kind: "empty" };
  if (locksDiscardPile(top)) return { kind: "locked" };

  const opened = view.opened[view.team];
  const makesRun = cleanRunWindows([top, ...view.hand]).some((run) => run.includes(top));
  const extendsOurs =
    opened &&
    view.melds[view.team].some((meld) => {
      if (isDirty(meld) || meld.suit !== top.suit) return false;
      const arrangement = arrangeMeld([...meld.slots.map((s) => s.card), top]);
      return arrangement !== null && !isDirty(arrangement);
    });
  if (!makesRun && !extendsOurs) return { kind: "noFit" };

  // Opening through the pile: the cleanest way to reach the minimum.
  const plays = planTake(view, top);
  if (plays) return { kind: "fits", plays };
  if (opened) return { kind: "blocked" };

  const have = mostOpeningPoints({ hand: view.hand, keepInHand: keepAfterTake(view), top });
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
  const fromHand = mostOpeningPoints({ hand, keepInHand: 2 });
  const top = view.discardPile.at(-1);
  if (!canTakePile || !top || locksDiscardPile(top)) return fromHand;
  return Math.max(fromHand, mostOpeningPoints({ hand, keepInHand: keepAfterTake(view), top }));
}
