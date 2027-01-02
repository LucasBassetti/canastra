import { ConvexError, v } from "convex/values";
import { chooseAction } from "../bot/index";
import { encodeView, packMelds, unpackMelds } from "../engine/codec";
import { applyAction } from "../engine/game";
import { resolvePlays } from "../engine/plays";
import { type Action, type GameState, type Play, type Seat, teamOf } from "../engine/types";
import { projectView } from "../engine/view";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx, mutation, query } from "./_generated/server";
import { readKnown, readState, saveState } from "./gameStore";
import { isOnline, recordRoundEnd, requirePlayer, seatOfPlayer, touchPresence } from "./lib";
import { actionValidator, playValidator } from "./validators";
import { stopVoiceOnTakeover } from "./voice";

/** A bot plays its whole turn (draw, then lay down and discard) in one step after this delay. */
const BOT_TURN_DELAY_MS = 2200;
/** How long an offline player's turn waits before a bot plays it. */
const ABSENCE_TIMEOUT_MS = 60_000;
/** While the player on turn is online and thinking, how often to look again. */
const ONLINE_RECHECK_MS = 120_000;
/** Round summary stays up this long before the next round starts on its own. */
const ROUND_BREAK_MS = 45_000;

/** For scheduled jobs: the game may have been deleted by the daily cleanup since they were queued. */
async function loadGameIfExists(ctx: MutationCtx, gameId: Id<"games">) {
  const game = await ctx.db.get(gameId);
  if (!game) return null;
  const room = await ctx.db.get(game.roomId);
  if (!room) return null;
  return { game, room, state: readState(game) };
}

async function loadGame(ctx: MutationCtx, gameId: Id<"games">) {
  const game = await ctx.db.get(gameId);
  if (!game) throw new ConvexError({ code: "GAME_NOT_FOUND" });
  const room = (await ctx.db.get(game.roomId)) as Doc<"rooms">;
  return { game, room, state: readState(game) };
}

/** Decides who acts next and schedules bots, absence checks or the next round. */
export async function scheduleNextStep(ctx: MutationCtx, game: Doc<"games">, room: Doc<"rooms">) {
  const state = readState(game);
  const version = game.version;

  // Only the action that ends a round (or the game) gets here in these states, so each end
  // counts once.
  if (state.status === "gameOver") {
    await ctx.db.patch(room._id, { status: "finished" });
    await recordRoundEnd(ctx, room, state);
    return;
  }
  if (state.status === "roundOver") {
    await recordRoundEnd(ctx, room, state);
    await ctx.scheduler.runAfter(ROUND_BREAK_MS, internal.games.autoNextRound, { gameId: game._id, version });
    return;
  }

  const seat = state.round.turnSeat;
  const slot = room.seats[seat];
  if (slot?.kind === "bot" || game.takeover[seat]) {
    await ctx.scheduler.runAfter(BOT_TURN_DELAY_MS, internal.games.botTurn, {
      gameId: game._id,
      seat,
      version,
    });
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
  takeover = game.takeover,
) {
  const prev = readState(game);
  const result = applyAction(prev, seat as Seat, action);
  if (!result.ok) throw new ConvexError({ ...result.error });
  const version = result.state.version;
  await saveState(ctx, game, prev, result.state, { takeover });
  await clearDraft(ctx, game._id);
  await scheduleNextStep(ctx, { ...game, state: result.state, version, takeover }, room);
}

export const view = query({
  // `compact`: the device can decode the compact view. Older app versions (still open on some
  // phones after a deploy) don't send it and keep getting the full one.
  args: { token: v.string(), gameId: v.id("games"), compact: v.optional(v.boolean()) },
  handler: async (ctx, { token, gameId, compact }) => {
    const player = await requirePlayer(ctx, token);
    const game = await ctx.db.get(gameId);
    if (!game) throw new ConvexError({ code: "GAME_NOT_FOUND" });
    const room = (await ctx.db.get(game.roomId)) as Doc<"rooms">;
    const seat = seatOfPlayer(room, player._id);
    if (seat === -1) throw new ConvexError({ code: "NOT_SEATED" });

    const seats = await Promise.all(
      room.seats.map(async (slot, i) => {
        if (slot.kind !== "human") return { name: game.botNames?.[i] ?? null, isBot: true, takenOver: false };
        const name = slot.name ?? (await ctx.db.get(slot.playerId))?.name ?? "?";
        return { name, isBot: false, takenOver: game.takeover[i] ?? false };
      }),
    );
    return {
      roomCode: room.code,
      isHost: room.hostPlayerId === player._id,
      voiceEnabled: !room.voiceDisabled,
      /** The room's current game: differs from this one once someone started a rematch. */
      currentGameId: room.gameId ?? gameId,
      seats,
      // Compact on the wire (cards as 2-character codes); the device decodes it.
      view: compact
        ? encodeView(projectView(readState(game), seat as Seat))
        : projectView(readState(game), seat as Seat),
    };
  },
});

/** What the table sees of the current player's unsent melds, or null. */
function draftPreview(game: Doc<"games">, draft: { seat: number; version: number; plays: Play[] }) {
  const state = readState(game);
  if (draft.version !== game.version || state.status !== "playing") return null;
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

/**
 * What a draft shows while the pile isn't taken yet: the player may still cancel, so the other
 * team sees only the meld with the pile's top card, not the other cards from the hand.
 */
function takingPile(
  game: Doc<"games">,
  room: Doc<"rooms">,
  draft: { seat: number; version: number; plays: Play[] },
) {
  const top = readState(game).round.discardPile.at(-1);
  const withTop = draft.plays.filter((play) => top && play.cardIds.includes(top.id));
  const shown = withTop.length > 0 ? draftPreview(game, { ...draft, plays: withTop }) : null;
  return {
    fullFor: room.seats.flatMap((slot, i) =>
      slot.kind === "human" && i % 2 === draft.seat % 2 ? [slot.playerId] : [],
    ),
    ...(shown ? { publicMelds: packMelds(shown.melds), publicNewMeldIds: shown.newMeldIds } : {}),
  };
}

async function clearDraft(ctx: MutationCtx, gameId: Id<"games">) {
  const existing = await ctx.db
    .query("drafts")
    .withIndex("by_game", (q) => q.eq("gameId", gameId))
    .unique();
  if (existing) await ctx.db.delete(existing._id);
}

/** The melds the player on turn is laying down (shown live to the table), or null. */
export const draft = query({
  // `compact`: the device unpacks the melds itself (cards as short codes). Older app versions
  // don't send it and get full melds, unpacked here (no extra database reads).
  args: { token: v.string(), gameId: v.id("games"), compact: v.optional(v.boolean()) },
  handler: async (ctx, { token, gameId, compact }) => {
    const player = await requirePlayer(ctx, token);
    const doc = await ctx.db
      .query("drafts")
      .withIndex("by_game", (q) => q.eq("gameId", gameId))
      .unique();
    if (!doc) return null;
    const limited = doc.fullFor !== undefined && !doc.fullFor.includes(player._id);
    if (limited && doc.publicMelds === undefined) return null;
    const stored = limited ? doc.publicMelds : doc.melds;
    const melds = compact || typeof stored !== "string" ? stored : unpackMelds(stored);
    const newMeldIds = limited ? (doc.publicNewMeldIds ?? []) : doc.newMeldIds;
    return { seat: doc.seat, team: doc.team, melds, newMeldIds };
  },
});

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
    // Kept in its own small document: rewriting the big game document on every staged meld made
    // every player's game view reload.
    if (plays.length === 0) return clearDraft(ctx, gameId);
    const preview = draftPreview(game, { seat, version, plays });
    if (!preview) return; // never publish an invalid layout
    const existing = await ctx.db
      .query("drafts")
      .withIndex("by_game", (q) => q.eq("gameId", gameId))
      .unique();
    // Packed (cards as 2-character codes): about a tenth of the size, and every other player's
    // draft query reads it again on each change.
    const doc = {
      gameId,
      seat,
      team: preview.team,
      melds: packMelds(preview.melds),
      newMeldIds: preview.newMeldIds,
      ...(state.round.phase === "draw" ? takingPile(game, room, { seat, version, plays }) : {}),
    };
    if (existing) await ctx.db.replace(existing._id, doc);
    else await ctx.db.insert("drafts", doc);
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
    await commit(ctx, game, room, seat, compatibleAction(readState(game), action as Action), takeover);
  },
});

/** Client heartbeat while on the table: marks presence and hands the seat back after a takeover. */
export const heartbeat = mutation({
  args: { token: v.string(), gameId: v.id("games") },
  handler: async (ctx, { token, gameId }) => {
    const player = await requirePlayer(ctx, token);
    // A player who was already online can't have been taken over, and their table can't be
    // paused: skip reading the (large) game document, which most heartbeats did for nothing.
    if (await touchPresence(ctx, player._id)) return;
    const { game, room, state } = await loadGame(ctx, gameId);
    const seat = seatOfPlayer(room, player._id);
    if (seat === -1 || (!game.takeover[seat] && !game.paused)) return;
    const tookBack = game.takeover[seat] === true;
    const takeover = game.takeover.map((t, i) => (i === seat ? false : t));
    await ctx.db.patch(game._id, { takeover, paused: false });
    if (room.idle) await ctx.db.patch(room._id, { idle: false });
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
    const loaded = await loadGameIfExists(ctx, gameId);
    if (!loaded) return;
    const { game, room, state } = loaded;
    if (game.version !== version || state.status !== "playing" || state.round.turnSeat !== seat) return;
    if (room.seats[seat]?.kind !== "bot" && !game.takeover[seat]) return;
    if (!(await anyoneOnline(ctx, room))) {
      await ctx.db.patch(game._id, { paused: true });
      await ctx.db.patch(room._id, { idle: true });
      return;
    }

    // The whole turn in one write (draw, then lay down and discard): half the writes, and the
    // table's views reload once per bot turn instead of twice.
    // What each player picked up from the pile this round comes from the game document
    // (games saved before it was kept fall back to the log tail they carry).
    const known = readKnown(game) ?? undefined;
    let current = state;
    const actions: Action[] = [];
    for (let step = 0; step < 4; step++) {
      if (current.status !== "playing" || current.round.turnSeat !== seat) break;
      const view = { ...projectView(current, seat as Seat), known };
      let action = chooseAction(view);
      let result = applyAction(current, seat as Seat, action);
      if (!result.ok) {
        console.error("Bot chose an illegal action", { gameId, seat, action });
        action =
          view.turn.phase === "draw"
            ? view.stockCount > 0
              ? { type: "drawFromStock" }
              : { type: "endRound" }
            : safeDiscard(view.hand.map((c) => c.id));
        result = applyAction(current, seat as Seat, action);
        if (!result.ok) break;
      }
      current = result.state;
      actions.push(action);
    }
    if (actions.length === 0) return;
    await saveState(ctx, game, state, current);
    await clearDraft(ctx, game._id);
    await scheduleNextStep(ctx, { ...game, state: current, version: current.version }, room);
  },
});

const safeDiscard = (hand: string[]): Action => ({ type: "commitTurn", plays: [], discard: hand[0] ?? null });

export const checkAbsence = internalMutation({
  args: { gameId: v.id("games"), seat: v.number(), version: v.number() },
  handler: async (ctx, { gameId, seat, version }) => {
    const loaded = await loadGameIfExists(ctx, gameId);
    if (!loaded) return;
    const { game, room, state } = loaded;
    if (game.version !== version || state.status !== "playing" || state.round.turnSeat !== seat) return;
    const slot = room.seats[seat];
    if (slot?.kind !== "human") return;

    if (await isOnline(ctx, slot.playerId)) {
      // Online but thinking: no time pressure, just look again later.
      await ctx.scheduler.runAfter(ONLINE_RECHECK_MS, internal.games.checkAbsence, {
        gameId,
        seat,
        version,
      });
      return;
    }
    const takeover = game.takeover.map((t, i) => (i === seat ? true : t));
    await ctx.db.patch(game._id, { takeover });
    await stopVoiceOnTakeover(ctx, room, gameId, takeover);
    await scheduleNextStep(ctx, { ...game, takeover }, room);
  },
});

export const autoNextRound = internalMutation({
  args: { gameId: v.id("games"), version: v.number() },
  handler: async (ctx, { gameId, version }) => {
    const loaded = await loadGameIfExists(ctx, gameId);
    if (!loaded) return;
    const { game, room, state } = loaded;
    if (game.version !== version || state.status !== "roundOver") return;
    const humans = room.seats.flatMap((s) => (s.kind === "human" ? [s.playerId] : []));
    const anyoneHere = (await Promise.all(humans.map((id) => isOnline(ctx, id)))).some(Boolean);
    if (!anyoneHere) return; // wait for someone to come back and tap "next round"
    await commit(ctx, game, room, 0, { type: "startNextRound" });
  },
});
