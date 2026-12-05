import { createDeck } from "../engine/cards";
import { applyAction, createGame } from "../engine/game";
import type { Action, GameState, Seat, TeamId } from "../engine/types";
import { type PlayerView, projectView } from "../engine/view";

export type Policy = (view: PlayerView) => Action;

export type GameResult = {
  winner: TeamId | null;
  scores: Record<TeamId, number>;
  rounds: number;
  actions: number;
  rejected: number;
};

const MAX_ACTIONS = 20_000;

const DECK_SIZE = createDeck().length;

/** Every card is somewhere exactly once. Throws when an invariant breaks. */
export function assertCardsConserved(state: GameState) {
  const { round } = state;
  const ids = [
    ...round.stock,
    ...round.discardPile,
    ...round.hands.flat(),
    ...round.melds.A.flatMap((m) => m.slots.map((s) => s.card)),
    ...round.melds.B.flatMap((m) => m.slots.map((s) => s.card)),
  ].map((c) => c.id);
  if (ids.length !== DECK_SIZE || new Set(ids).size !== DECK_SIZE) {
    throw new Error(`Card conservation broken: ${ids.length} cards, ${new Set(ids).size} unique`);
  }
}

/** Plays a whole game. Seats 0 and 2 are team A, 1 and 3 team B. */
export function playGame(seed: string, policies: [Policy, Policy, Policy, Policy]): GameResult {
  let state = createGame(seed);
  let actions = 0;
  let rejected = 0;

  while (state.status !== "gameOver") {
    if (++actions > MAX_ACTIONS) throw new Error(`Game ${seed} did not finish`);
    const seat: Seat = state.status === "roundOver" ? 0 : state.round.turnSeat;
    const view = projectView(state, seat);
    const action = policies[seat](view);
    const result = applyAction(state, seat, action);
    if (!result.ok) {
      rejected++;
      throw new Error(
        `Seat ${seat} sent an illegal ${action.type} in ${seed}: ${JSON.stringify(result.error)}`,
      );
    }
    state = result.state;
    assertCardsConserved(state);
  }

  return {
    winner: state.winner,
    scores: state.scores,
    rounds: state.history.length,
    actions,
    rejected,
  };
}
