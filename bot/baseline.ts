import { type Card, cardPoints } from "../engine/cards";
import { resolveTurnEnd } from "../engine/plays";
import type { Action, Play } from "../engine/types";
import type { PlayerView } from "../engine/view";
import { findCleanRuns, isWildCard } from "./runs";

/**
 * Naive reference bot for simulations: always draws from the stock, lays clean runs
 * once it can open, discards its highest non-wild card.
 */
export function baselineAction(view: PlayerView): Action {
  if (view.status === "roundOver") return { type: "startNextRound" };
  if (view.turn.phase === "draw")
    return view.stockCount > 0 ? { type: "drawFromStock" } : { type: "endRound" };

  const runs = findCleanRuns(view.hand);
  let plays: Play[] = runs.map((run) => ({ type: "newMeld", cardIds: run.map((c) => c.id) }));
  let remaining = view.hand.filter((c) => !runs.some((r) => r.includes(c)));
  if (remaining.length < 2) {
    plays = [];
    remaining = view.hand;
  }
  const discard = [...remaining].sort(
    (a, b) => Number(isWildCard(a)) - Number(isWildCard(b)) || cardPoints(b) - cardPoints(a),
  )[0] as Card;

  let n = 0;
  const ctx = {
    hand: view.hand,
    melds: view.melds[view.team],
    opened: view.opened[view.team],
    openingMinimum: view.openingMinimum[view.team],
    newMeldId: () => `b${n++}`,
  };
  if (resolveTurnEnd(ctx, plays, discard.id).ok) return { type: "commitTurn", plays, discard: discard.id };
  return { type: "commitTurn", plays: [], discard: discard.id };
}
