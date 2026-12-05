import { type Card, cardPoints, locksDiscardPile } from "../engine/cards";
import { arrangeMeld, isDirty } from "../engine/melds";
import type { Play } from "../engine/types";
import type { PlayerView } from "../engine/view";
import { planNewMelds, planTake } from "./index";
import { findCleanRuns } from "./runs";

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

  const plays = planTake(view, top);
  if (plays) return { kind: "fits", plays };
  if (opened) return { kind: "blocked" };

  // Best opening we could reach: the run with the top card plus every other meld in hand.
  const rest = view.hand.filter((c) => !withTop.includes(c));
  const extra = planNewMelds(rest, true).plays.flatMap((p) => p.cardIds);
  const have = points(withTop) + points(rest.filter((c) => extra.includes(c.id)));
  const need = view.openingMinimum[view.team];
  return have < need ? { kind: "needsPoints", have, need } : { kind: "blocked" };
}
