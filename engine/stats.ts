import { isCanasta, isCleanCanasta } from "./melds";
import { type GameState, type Seat, teamOf } from "./types";

/** What a round that just ended (and the game, if it ended too) adds to one seat's stats. */
export type RoundStats = {
  /** The seat's team score for the round. */
  points: number;
  wentOut: boolean;
  /** Canastas on the seat's team side at the end of the round. */
  cleanCanastas: number;
  dirtyCanastas: number;
  gameCompleted: boolean;
  won: boolean;
};

/** Reads a state whose status is "roundOver" or "gameOver" (the ended round is still in it). */
export function roundStats(state: GameState, seat: Seat): RoundStats {
  const team = teamOf(seat);
  const summary = state.history.at(-1);
  const melds = state.round.melds[team];
  const gameCompleted = state.status === "gameOver";
  return {
    points: summary?.teams[team].total ?? 0,
    wentOut: summary?.wentOutSeat === seat,
    cleanCanastas: melds.filter((m) => isCleanCanasta(m)).length,
    dirtyCanastas: melds.filter((m) => isCanasta(m) && !isCleanCanasta(m)).length,
    gameCompleted,
    won: gameCompleted && state.winner === team,
  };
}
