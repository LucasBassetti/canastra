import { type Card, cardFromId } from "./cards";

/**
 * Test helper: builds cards from short codes ("H7", "D10", "SA", "JK").
 * Repeated codes get the second copy, jokers are numbered in order.
 */
export function cardsOf(codes: string, used: Set<string> = new Set()): Card[] {
  return codes
    .trim()
    .split(/\s+/)
    .map((code) => {
      if (code === "JK") {
        for (let i = 1; i <= 4; i++) {
          if (!used.has(`JK${i}`)) {
            used.add(`JK${i}`);
            return cardFromId(`JK${i}`);
          }
        }
        throw new Error("Out of jokers");
      }
      const id = used.has(`${code}a`) ? `${code}b` : `${code}a`;
      if (used.has(id)) throw new Error(`Out of copies for ${code}`);
      used.add(id);
      return cardFromId(id);
    });
}

import { createGame } from "./game";
import { arrangeMeld } from "./melds";
import type { GameState, Seat, TeamId } from "./types";

type Setup = {
  hands?: Partial<Record<Seat, string>>;
  stock?: string;
  pile?: string;
  melds?: Partial<Record<TeamId, string[]>>;
  opened?: Partial<Record<TeamId, boolean>>;
  turnSeat?: Seat;
  phase?: "draw" | "play";
  isFirstTurn?: boolean;
  scores?: Record<TeamId, number>;
};

/** Builds a game state with exact cards for rule tests. Card codes as in `cardsOf`. */
export function setupGame(s: Setup): GameState {
  const used = new Set<string>();
  const take = (codes: string | undefined) => (codes ? cardsOf(codes, used) : []);
  const state = createGame("test");
  const round = state.round;
  round.hands = [take(s.hands?.[0]), take(s.hands?.[1]), take(s.hands?.[2]), take(s.hands?.[3])];
  round.stock = s.stock === undefined ? take("S4 S5 S6 S7 S8") : take(s.stock);
  round.discardPile = take(s.pile);
  let id = 100;
  for (const team of ["A", "B"] as const) {
    round.melds[team] = (s.melds?.[team] ?? []).map((codes) => {
      const arrangement = arrangeMeld(take(codes));
      if (!arrangement) throw new Error(`Invalid test meld: ${codes}`);
      return { id: `m${id++}`, ...arrangement };
    });
    round.opened[team] = s.opened?.[team] ?? round.melds[team].length > 0;
  }
  round.turnSeat = s.turnSeat ?? 1;
  round.phase = s.phase ?? "draw";
  round.isFirstTurn = s.isFirstTurn ?? false;
  if (s.scores) state.scores = s.scores;
  return state;
}
