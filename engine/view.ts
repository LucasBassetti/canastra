import type { Card } from "./cards";
import { locksDiscardPile } from "./cards";
import { clone } from "./clone";
import type { KnownHands } from "./known";
import type { Meld } from "./melds";
import type { GameEvent, GameState, GameStatus, RoundSummary, Seat, TeamId } from "./types";
import { teamOf } from "./types";

/** What one seat is allowed to know. The UI and the bot only ever see this. */
export type PlayerView = {
  seat: Seat;
  team: TeamId;
  version: number;
  status: GameStatus;
  scores: Record<TeamId, number>;
  winner: TeamId | null;
  roundNumber: number;
  dealer: Seat;
  turn: {
    seat: Seat;
    phase: "draw" | "play";
    canRedraw: boolean;
    drawnCardId: string | null;
    /** Meld that took the discard pile's top card this turn: no wild in it until the next turn. */
    pileMeldId: string | null;
  };
  hand: Card[];
  handCounts: [number, number, number, number];
  stockCount: number;
  discardPile: Card[];
  discardPileLocked: boolean;
  melds: Record<TeamId, Meld[]>;
  opened: Record<TeamId, boolean>;
  openingMinimum: Record<TeamId, number>;
  log: GameEvent[];
  history: RoundSummary[];
  /**
   * Cards each seat took from the pile this round and still holds, when the caller has them
   * (the server keeps them so bots don't need the round's whole log). See engine/known.ts.
   */
  known?: KnownHands;
};

export function projectView(state: GameState, seat: Seat): PlayerView {
  const { round } = state;
  const isMyTurn = round.turnSeat === seat;
  const top = round.discardPile.at(-1);
  return clone({
    seat,
    team: teamOf(seat),
    version: state.version,
    status: state.status,
    scores: state.scores,
    winner: state.winner,
    roundNumber: round.number,
    dealer: round.dealer,
    turn: {
      seat: round.turnSeat,
      phase: round.phase,
      canRedraw: isMyTurn && round.phase === "play" && round.isFirstTurn && round.drawnCardId !== null,
      drawnCardId: isMyTurn ? round.drawnCardId : null,
      pileMeldId: round.phase === "play" ? (round.pileMeldId ?? null) : null,
    },
    hand: round.hands[seat],
    handCounts: round.hands.map((h) => h.length) as [number, number, number, number],
    stockCount: round.stock.length,
    discardPile: round.discardPile,
    discardPileLocked: top !== undefined && locksDiscardPile(top),
    melds: round.melds,
    opened: round.opened,
    openingMinimum: round.openingMinimum,
    log: round.log,
    history: state.history,
  });
}
