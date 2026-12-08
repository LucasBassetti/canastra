import { type Card, createDeck, locksDiscardPile } from "./cards";
import { clone } from "./clone";
import type { Meld } from "./melds";
import { type PlayContext, type ResolvedPlay, resolveTakeDiscardPile, resolveTurnEnd } from "./plays";
import { createRng, shuffle } from "./rng";
import { openingMinimumFor, scoreRound } from "./scoring";
import {
  type Action,
  type ActionResult,
  type GameEvent,
  type GameState,
  HAND_SIZE,
  type Hands,
  nextSeat,
  type RoundEndReason,
  type RoundState,
  type RuleError,
  type Seat,
  TEAMS,
  type TeamId,
  teamOf,
  WINNING_SCORE,
} from "./types";

type EventBody = GameEvent extends infer E ? (E extends GameEvent ? Omit<E, "seq" | "seat"> : never) : never;

export function dealRound(
  seed: string,
  number: number,
  dealer: Seat,
  scores: Record<TeamId, number>,
): RoundState {
  const deck = shuffle(createDeck(), createRng(`${seed}:round:${number}`));
  const hands: Hands = [[], [], [], []];
  let seat = nextSeat(dealer);
  for (let i = 0; i < HAND_SIZE * 4; i++) {
    hands[seat].push(deck.pop() as Card);
    seat = nextSeat(seat);
  }
  return {
    number,
    dealer,
    turnSeat: nextSeat(dealer),
    phase: "draw",
    isFirstTurn: true,
    drawnCardId: null,
    pileMeldId: null,
    stockExhausted: false,
    stock: deck,
    discardPile: [],
    hands,
    melds: { A: [], B: [] },
    opened: { A: false, B: false },
    openingMinimum: { A: openingMinimumFor(scores.A), B: openingMinimumFor(scores.B) },
    nextMeldId: 1,
    log: [],
  };
}

export function createGame(seed: string): GameState {
  const scores = { A: 0, B: 0 };
  return {
    seed,
    version: 0,
    status: "playing",
    scores,
    round: dealRound(seed, 1, 0, scores),
    history: [],
    winner: null,
  };
}

const fail = (error: RuleError): ActionResult => ({ ok: false, error });

function log(round: RoundState, seat: Seat, body: EventBody) {
  // Continues from the last event kept: the stored game keeps only the tail of the log.
  round.log.push({ seq: (round.log.at(-1)?.seq ?? 0) + 1, seat, ...body } as GameEvent);
}

function logPlays(round: RoundState, seat: Seat, resolved: ResolvedPlay[]) {
  for (const play of resolved) log(round, seat, play);
}

function playContext(round: RoundState, seat: Seat): PlayContext {
  const team = teamOf(seat);
  return {
    hand: round.hands[seat],
    melds: round.melds[team],
    opened: round.opened[team],
    openingMinimum: round.openingMinimum[team],
    pileMeldId: round.turnSeat === seat ? (round.pileMeldId ?? null) : null,
    newMeldId: () => `m${round.nextMeldId++}`,
  };
}

function applyMelds(round: RoundState, team: TeamId, melds: Meld[], laidPoints: number) {
  round.melds[team] = melds;
  if (laidPoints > 0) round.opened[team] = true;
}

function endRound(state: GameState, reason: RoundEndReason, wentOutSeat: Seat | null) {
  const { round } = state;
  const teams = scoreRound(round.melds, round.hands, reason, wentOutSeat);
  for (const team of TEAMS) state.scores[team] += teams[team].total;
  state.history.push({
    round: round.number,
    reason,
    wentOutSeat,
    teams,
    scoresAfter: { ...state.scores },
  });

  const { A, B } = state.scores;
  if ((A >= WINNING_SCORE || B >= WINNING_SCORE) && A !== B) {
    state.status = "gameOver";
    state.winner = A > B ? "A" : "B";
  } else {
    state.status = "roundOver";
  }
}

/** The only way game state changes. Pure: returns a new state or a rule error. */
export function applyAction(current: GameState, seat: Seat, action: Action): ActionResult {
  const state = clone(current);
  const { round } = state;

  if (action.type === "startNextRound") {
    if (state.status !== "roundOver") return fail({ code: "ROUND_NOT_OVER" });
    state.round = dealRound(state.seed, round.number + 1, nextSeat(round.dealer), state.scores);
    state.status = "playing";
    state.version++;
    return { ok: true, state };
  }

  if (state.status !== "playing") return fail({ code: "GAME_NOT_PLAYING" });
  if (seat !== round.turnSeat) return fail({ code: "NOT_YOUR_TURN" });
  const team = teamOf(seat);

  switch (action.type) {
    case "drawFromStock": {
      if (round.phase !== "draw") return fail({ code: "WRONG_PHASE" });
      if (round.stock.length === 0) return fail({ code: "STOCK_EMPTY" });
      const card = round.stock.pop() as Card;
      round.hands[seat].push(card);
      round.drawnCardId = card.id;
      round.stockExhausted = round.stock.length === 0;
      round.phase = "play";
      log(round, seat, { type: "drewFromStock" });
      break;
    }

    case "redrawFirstCard": {
      const hand = round.hands[seat];
      const index = hand.findIndex((c) => c.id === round.drawnCardId);
      if (round.phase !== "play" || !round.isFirstTurn || index === -1 || round.stock.length === 0) {
        return fail({ code: "REDRAW_NOT_ALLOWED" });
      }
      const [discarded] = hand.splice(index, 1) as [Card];
      round.discardPile.push(discarded);
      const card = round.stock.pop() as Card;
      hand.push(card);
      round.drawnCardId = card.id;
      round.isFirstTurn = false;
      round.stockExhausted = round.stock.length === 0;
      log(round, seat, { type: "redrew", discarded });
      break;
    }

    case "takeDiscardPile": {
      if (round.phase !== "draw") return fail({ code: "WRONG_PHASE" });
      const top = round.discardPile.at(-1);
      if (!top) return fail({ code: "DISCARD_PILE_EMPTY" });
      if (locksDiscardPile(top)) return fail({ code: "DISCARD_PILE_LOCKED" });

      const pile = round.discardPile;
      const outcome = resolveTakeDiscardPile(playContext(round, seat), pile, action.plays);
      if (!outcome.ok) return fail(outcome.error);

      round.discardPile = [];
      applyMelds(round, team, outcome.value.melds, outcome.value.laidPoints);
      round.hands[seat] = outcome.value.hand;
      round.phase = "play";
      round.isFirstTurn = false;
      round.drawnCardId = null;
      round.pileMeldId =
        outcome.value.resolved.find((r) => r.cards.some((c) => c.id === top.id))?.meldId ?? null;
      log(round, seat, { type: "tookDiscardPile", cards: pile });
      logPlays(round, seat, outcome.value.resolved);
      break;
    }

    case "endRound": {
      if (round.phase !== "draw") return fail({ code: "WRONG_PHASE" });
      if (round.stock.length > 0) return fail({ code: "STOCK_NOT_EMPTY" });
      endRound(state, "stockExhausted", null);
      break;
    }

    case "commitTurn": {
      if (round.phase !== "play") return fail({ code: "WRONG_PHASE" });
      const outcome = resolveTurnEnd(playContext(round, seat), action.plays, action.discard);
      if (!outcome.ok) return fail(outcome.error);
      const { melds, laidPoints, hand, discard, wentOut, resolved } = outcome.value;

      applyMelds(round, team, melds, laidPoints);
      round.hands[seat] = hand;
      logPlays(round, seat, resolved);
      if (discard) {
        round.discardPile.push(discard);
        log(round, seat, { type: "discarded", card: discard });
      }

      if (wentOut) {
        log(round, seat, { type: "wentOut" });
        endRound(state, "wentOut", seat);
      } else {
        // With the stock empty the round goes on: the next player may take the pile or end it.
        round.turnSeat = nextSeat(seat);
        round.phase = "draw";
        round.isFirstTurn = false;
        round.drawnCardId = null;
        round.pileMeldId = null;
      }
      break;
    }
  }

  state.version++;
  return { ok: true, state };
}
