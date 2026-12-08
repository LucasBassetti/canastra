import { ConvexError, v } from "convex/values";
import { chooseAction } from "../bot/index";
import { applyAction } from "../engine/game";
import { resolvePlays } from "../engine/plays";
import { type Action, type GameState, type Seat, teamOf } from "../engine/types";
import { projectView } from "../engine/view";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx, mutation, query } from "./_generated/server";
import { isOnline, requirePlayer, seatOfPlayer, touchPresence } from "./lib";
import { actionValidator, playValidator } from "./validators";

const BOT_DRAW_DELAY_MS = 1200;
const BOT_PLAY_DELAY_MS = 1800;
/** How long an offline player's turn waits before a bot plays it. */
const ABSENCE_TIMEOUT_MS = 60_000;
/** Round summary stays up this long before the next round starts on its own. */
const ROUND_BREAK_MS = 45_000;

async function loadGame(ctx: MutationCtx, gameId: Id<"games">) {
  const game = await ctx.db.get(gameId);
  if (!game) throw new ConvexError({ code: "GAME_NOT_FOUND" });
  const room = (await ctx.db.get(game.roomId)) as Doc<"rooms">;
  return { game, room, state: game.state as GameState };
}

/** Decides who acts next and schedules bots, absence checks or the next round. */
export async function scheduleNextStep(ctx: MutationCtx, game: Doc<"games">, room: Doc<"rooms">) {
  const state = game.state as GameState;
  const version = game.version;

  if (state.status === "gameOver") {
    await ctx.db.patch(room._id, { status: "finished" });
    return;
  }
  if (state.status === "roundOver") {
    await ctx.scheduler.runAfter(ROUND_BREAK_MS, internal.games.autoNextRound, { gameId: game._id, version });
    return;
  }

  const seat = state.round.turnSeat;
  const slot = room.seats[seat];
  if (slot?.kind === "bot" || game.takeover[seat]) {
    const delay = state.round.phase === "draw" ? BOT_DRAW_DELAY_MS : BOT_PLAY_DELAY_MS;
    await ctx.scheduler.runAfter(delay, internal.games.botTurn, { gameId: game._id, seat, version });
  } else {
    await ctx.scheduler.runAfter(ABSENCE_TIMEOUT_MS, internal.games.checkAbsence, {
      gameId: game._id,
      seat,
      version,
    });
  }
}

async function commit(
  ctx: MutationCtx,
  game: Doc<"games">,
  room: Doc<"rooms">,
  seat: number,
  action: Action,
  byBot: boolean,
  takeover = game.takeover,
) {
  const result = applyAction(game.state as GameState, seat as Seat, action);
  if (!result.ok) throw new ConvexError({ ...result.error });
  const version = result.state.version;
  await ctx.db.patch(game._id, { state: result.state, version, takeover, draft: undefined });
  await ctx.db.insert("gameActions", { gameId: game._id, version, seat, action, byBot });
  await scheduleNextStep(ctx, { ...game, state: result.state, version, takeover }, room);
}

export const view = query({
  args: { token: v.string(), gameId: v.id("games") },
  handler: async (ctx, { token, gameId }) => {
    const player = await requirePlayer(ctx, token);
    const game = await ctx.db.get(gameId);
    if (!game) throw new ConvexError({ code: "GAME_NOT_FOUND" });
    const room = (await ctx.db.get(game.roomId)) as Doc<"rooms">;
    const seat = seatOfPlayer(room, player._id);
    if (seat === -1) throw new ConvexError({ code: "NOT_SEATED" });

    const seats = await Promise.all(
      room.seats.map(async (slot, i) => {
        if (slot.kind !== "human") return { name: null, isBot: true, takenOver: false };
        const p = await ctx.db.get(slot.playerId);
        return { name: p?.name ?? "?", isBot: false, takenOver: game.takeover[i] ?? false };
      }),
    );
    return {
      roomCode: room.code,
      /** The room's current game: differs from this one once someone started a rematch. */
      currentGameId: room.gameId ?? gameId,
      seats,
      view: projectView(game.state as GameState, seat as Seat),
      draft: draftPreview(game),
    };
  },
});

/** What the table sees of the current player's unsent melds, or null. */
function draftPreview(game: Doc<"games">) {
  const state = game.state as GameState;
  const draft = game.draft;
  if (!draft || draft.version !== game.version || state.status !== "playing") return null;
  const seat = draft.seat as Seat;
  const team = teamOf(seat);
  const round = state.round;
  // While taking the pile, the pile's top card is part of the draft.
  const top = round.discardPile.at(-1);
  const hand = top ? [...round.hands[seat], top] : round.hands[seat];
  let n = 0;
  const result = resolvePlays(
    {
      hand,
      melds: round.melds[team],
      opened: true,
      openingMinimum: 0,
      pileMeldId: round.pileMeldId ?? null,
      newMeldId: () => `draft-${++n}`,
    },
    draft.plays,
  );
  if (!result.ok) return null;
  return {
    seat,
    team,
    melds: result.value.melds,
    newMeldIds: result.value.resolved.filter((r) => r.type === "laidDown").map((r) => r.meldId),
  };
}

/** Shares the melds the player is laying down this turn, before sending them. */
export const setDraft = mutation({
  args: { token: v.string(), gameId: v.id("games"), version: v.number(), plays: v.array(playValidator) },
  handler: async (ctx, { token, gameId, version, plays }) => {
    const player = await requirePlayer(ctx, token);
    const { game, room, state } = await loadGame(ctx, gameId);
    const seat = seatOfPlayer(room, player._id);
    if (
      seat === -1 ||
      game.version !== version ||
      state.status !== "playing" ||
      state.round.turnSeat !== seat
    ) {
      return; // stale or not this player's turn: nothing to share
    }
    const draft = plays.length > 0 ? { seat, version, plays } : undefined;
    const preview = draft ? draftPreview({ ...game, draft }) : null;
    if (draft && !preview) return; // never publish an invalid layout
    await ctx.db.patch(game._id, { draft });
  },
});

/**
 * Older app versions (still cached on some phones) have no "Encerrar rodada" button: with the
 * stock empty they can only tap the stock. Treat that as ending the round, which is what those
 * versions expected, instead of rejecting it and leaving the table stuck on their turn.
 */
export function compatibleAction(state: GameState, action: Action): Action {
  const round = state.round;
  if (action.type === "drawFromStock" && round.phase === "draw" && round.stock.length === 0) {
    return { type: "endRound" };
  }
  return action;
}

export const act = mutation({
  args: {
    token: v.string(),
    gameId: v.id("games"),
    expectedVersion: v.number(),
    action: actionValidator,
  },
  handler: async (ctx, { token, gameId, expectedVersion, action }) => {
    const player = await requirePlayer(ctx, token);
    const { game, room } = await loadGame(ctx, gameId);
    const seat = seatOfPlayer(room, player._id);
    if (seat === -1) throw new ConvexError({ code: "NOT_SEATED" });
    if (game.version !== expectedVersion) throw new ConvexError({ code: "STALE_VERSION" });
    await touchPresence(ctx, player._id);
    const takeover = game.takeover.map((t, i) => (i === seat ? false : t));
    await commit(
      ctx,
      game,
      room,
      seat,
      compatibleAction(game.state as GameState, action as Action),
      false,
      takeover,
    );
  },
});

/** Client heartbeat while on the table: marks presence and hands the seat back after a takeover. */
export const heartbeat = mutation({
  args: { token: v.string(), gameId: v.id("games") },
  handler: async (ctx, { token, gameId }) => {
    const player = await requirePlayer(ctx, token);
    await touchPresence(ctx, player._id);
    const { game, room, state } = await loadGame(ctx, gameId);
    const seat = seatOfPlayer(room, player._id);
    if (seat === -1 || (!game.takeover[seat] && !game.paused)) return;
    const tookBack = game.takeover[seat] === true;
    const takeover = game.takeover.map((t, i) => (i === seat ? false : t));
    await ctx.db.patch(game._id, { takeover, paused: false });
    // Resume a paused table, or hand the turn back to the player who just returned.
    if (state.status === "playing" && (game.paused || (tookBack && state.round.turnSeat === seat))) {
      await scheduleNextStep(ctx, { ...game, takeover, paused: false }, room);
    }
  },
});

/** Whether any person seated at the table has been seen recently. */
async function anyoneOnline(ctx: MutationCtx, room: Doc<"rooms">): Promise<boolean> {
  for (const slot of room.seats) {
    if (slot.kind === "human" && (await isOnline(ctx, slot.playerId))) return true;
  }
  return false;
}

export const botTurn = internalMutation({
  args: { gameId: v.id("games"), seat: v.number(), version: v.number() },
  handler: async (ctx, { gameId, seat, version }) => {
    const { game, room, state } = await loadGame(ctx, gameId);
    if (game.version !== version || state.status !== "playing" || state.round.turnSeat !== seat) return;
    if (room.seats[seat]?.kind !== "bot" && !game.takeover[seat]) return;
    if (!(await anyoneOnline(ctx, room))) {
      await ctx.db.patch(game._id, { paused: true });
      return;
    }

    const view = projectView(state, seat as Seat);
    let action = chooseAction(view);
    if (!applyAction(state, seat as Seat, action).ok) {
      console.error("Bot chose an illegal action", { gameId, seat, action });
      action =
        view.turn.phase === "draw"
          ? view.stockCount > 0
            ? { type: "drawFromStock" }
            : { type: "endRound" }
          : safeDiscard(view.hand.map((c) => c.id));
    }
    await commit(ctx, game, room, seat, action, true);
  },
});

const safeDiscard = (hand: string[]): Action => ({ type: "commitTurn", plays: [], discard: hand[0] ?? null });

export const checkAbsence = internalMutation({
  args: { gameId: v.id("games"), seat: v.number(), version: v.number() },
  handler: async (ctx, { gameId, seat, version }) => {
    const { game, room, state } = await loadGame(ctx, gameId);
    if (game.version !== version || state.status !== "playing" || state.round.turnSeat !== seat) return;
    const slot = room.seats[seat];
    if (slot?.kind !== "human") return;

    if (await isOnline(ctx, slot.playerId)) {
      // Online but thinking: no time pressure, just look again later.
      await ctx.scheduler.runAfter(ABSENCE_TIMEOUT_MS, internal.games.checkAbsence, {
        gameId,
        seat,
        version,
      });
      return;
    }
    const takeover = game.takeover.map((t, i) => (i === seat ? true : t));
    await ctx.db.patch(game._id, { takeover });
    await scheduleNextStep(ctx, { ...game, takeover }, room);
  },
});

export const autoNextRound = internalMutation({
  args: { gameId: v.id("games"), version: v.number() },
  handler: async (ctx, { gameId, version }) => {
    const { game, room, state } = await loadGame(ctx, gameId);
    if (game.version !== version || state.status !== "roundOver") return;
    const humans = room.seats.flatMap((s) => (s.kind === "human" ? [s.playerId] : []));
    const anyoneHere = (await Promise.all(humans.map((id) => isOnline(ctx, id)))).some(Boolean);
    if (!anyoneHere) return; // wait for someone to come back and tap "next round"
    await commit(ctx, game, room, 0, { type: "startNextRound" }, true);
  },
});
