import type { Card, CardId } from "./cards";
import type { Meld } from "./melds";

export type Seat = 0 | 1 | 2 | 3;
export type TeamId = "A" | "B";
export const SEATS: readonly Seat[] = [0, 1, 2, 3];
export const TEAMS: readonly TeamId[] = ["A", "B"];

export const HAND_SIZE = 15;
export const WINNING_SCORE = 5000;
export const GO_OUT_BONUS = 250;
export const NO_CLEAN_CANASTA_PENALTY = -250;

export const teamOf = (seat: Seat): TeamId => (seat % 2 === 0 ? "A" : "B");
export const partnerOf = (seat: Seat): Seat => ((seat + 2) % 4) as Seat;
export const nextSeat = (seat: Seat): Seat => ((seat + 1) % 4) as Seat;
export const otherTeam = (team: TeamId): TeamId => (team === "A" ? "B" : "A");

export type Play =
  | { type: "newMeld"; cardIds: CardId[] }
  | { type: "extendMeld"; meldId: string; cardIds: CardId[] };

export type Action =
  | { type: "drawFromStock" }
  /** First turn of a round only: discard the card just drawn and draw another (REGRAS §5.1). */
  | { type: "redrawFirstCard" }
  /** Plays must use the top card in a clean meld; if the team hasn't opened they must reach the minimum. */
  | { type: "takeDiscardPile"; plays: Play[] }
  /** Plays plus the discard. `discard: null` only when going out with an empty hand. */
  | { type: "commitTurn"; plays: Play[]; discard: CardId | null }
  /** Stock empty, at the start of a turn: end the round instead of taking the pile (REGRAS §8.2). */
  | { type: "endRound" }
  | { type: "startNextRound" };

export type RuleError =
  | { code: "GAME_NOT_PLAYING" }
  | { code: "ROUND_NOT_OVER" }
  | { code: "NOT_YOUR_TURN" }
  | { code: "WRONG_PHASE" }
  | { code: "DISCARD_PILE_EMPTY" }
  | { code: "DISCARD_PILE_LOCKED" }
  | { code: "NO_PLAYS" }
  | { code: "TOP_CARD_NOT_USED" }
  | { code: "TOP_CARD_NOT_CLEAN" }
  | { code: "TOP_CARD_NOT_ADJACENT" }
  | { code: "CARD_NOT_IN_HAND"; cardId: CardId }
  | { code: "INVALID_MELD"; cardIds: CardId[] }
  | { code: "MELD_NOT_FOUND"; meldId: string }
  | { code: "OPENING_MINIMUM_NOT_MET"; needed: number; got: number }
  | { code: "MUST_DISCARD" }
  | { code: "MUST_KEEP_A_CARD" }
  | { code: "NEEDS_CLEAN_MELD" }
  | { code: "PILE_MELD_STAYS_CLEAN" }
  | { code: "REDRAW_NOT_ALLOWED" }
  | { code: "STOCK_EMPTY" }
  | { code: "STOCK_NOT_EMPTY" };

export type RoundEndReason = "wentOut" | "stockExhausted";

export type TeamRoundScore = {
  meldPoints: number;
  canastaBonus: number;
  goOutBonus: number;
  /** Zero or negative. */
  handPenalty: number;
  /** Zero or NO_CLEAN_CANASTA_PENALTY. */
  noCleanCanastaPenalty: number;
  total: number;
};

export type RoundSummary = {
  round: number;
  reason: RoundEndReason;
  wentOutSeat: Seat | null;
  teams: Record<TeamId, TeamRoundScore>;
  scoresAfter: Record<TeamId, number>;
};

/** Public events: everything here was visible to every player at the table. */
export type GameEvent = { seq: number; seat: Seat } & (
  | { type: "drewFromStock" }
  | { type: "redrew"; discarded: Card }
  | { type: "tookDiscardPile"; cards: Card[] }
  | { type: "laidDown"; meldId: string; cards: Card[] }
  | { type: "extended"; meldId: string; cards: Card[] }
  | { type: "discarded"; card: Card }
  | { type: "wentOut" }
);

export type Hands = [Card[], Card[], Card[], Card[]];

export type RoundState = {
  number: number;
  dealer: Seat;
  turnSeat: Seat;
  phase: "draw" | "play";
  /** True during the round's first turn until the player redraws or commits. */
  isFirstTurn: boolean;
  /** Card drawn from the stock this turn (needed for the first-turn redraw). */
  drawnCardId: CardId | null;
  /** Meld that took the discard pile's top card this turn: it can't get a wild until the next turn. */
  pileMeldId?: string | null;
  /** Set when the last stock card is drawn; the round ends after that turn. */
  stockExhausted: boolean;
  stock: Card[];
  /** Bottom to top. */
  discardPile: Card[];
  hands: Hands;
  melds: Record<TeamId, Meld[]>;
  opened: Record<TeamId, boolean>;
  openingMinimum: Record<TeamId, number>;
  nextMeldId: number;
  log: GameEvent[];
};

export type GameStatus = "playing" | "roundOver" | "gameOver";

export type GameState = {
  seed: string;
  version: number;
  status: GameStatus;
  scores: Record<TeamId, number>;
  round: RoundState;
  history: RoundSummary[];
  winner: TeamId | null;
};

export type ActionResult = { ok: true; state: GameState } | { ok: false; error: RuleError };
