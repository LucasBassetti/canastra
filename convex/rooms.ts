import { ConvexError, v } from "convex/values";
import { createGame } from "../engine/game";
import type { Doc } from "./_generated/dataModel";
import { type MutationCtx, mutation, query } from "./_generated/server";
import { drawBotNames, namesAfterJoin } from "./botNames";
import { readState, storedState } from "./gameStore";
import { scheduleNextStep } from "./games";
import { peopleAt, recordGameStart, requirePlayer, roomByCode, seatOfPlayer, touchPresence } from "./lib";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I or O: easy to read aloud
const CODE_LENGTH = 4;
/** First joiner sits as the host's partner. */
const JOIN_ORDER = [2, 1, 3];

function randomCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

function requireHost(room: Doc<"rooms">, player: Doc<"players">) {
  if (room.hostPlayerId !== player._id) throw new ConvexError({ code: "HOST_ONLY" });
}

function requireLobby(room: Doc<"rooms">) {
  if (room.status !== "lobby") throw new ConvexError({ code: "ROOM_IN_PROGRESS" });
}

export const create = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const player = await requirePlayer(ctx, token);
    let code = randomCode();
    for (let tries = 0; tries < 20; tries++) {
      const taken = await ctx.db
        .query("rooms")
        .withIndex("by_code", (q) => q.eq("code", code))
        .first();
      if (!taken) break;
      code = randomCode();
    }
    await ctx.db.insert("rooms", {
      code,
      hostPlayerId: player._id,
      seats: [
        { kind: "human", playerId: player._id, name: player.name },
        { kind: "empty" },
        { kind: "empty" },
        { kind: "empty" },
      ],
      status: "lobby",
    });
    return code;
  },
});

/** Bot names for a new game at this table, never matching a person seated there. */
async function drawNamesFor(ctx: MutationCtx, room: Doc<"rooms">) {
  const seats = await Promise.all(
    room.seats.map(async (slot) =>
      slot.kind === "human"
        ? { isBot: false, name: slot.name ?? (await ctx.db.get(slot.playerId))?.name ?? null }
        : { isBot: true, name: null },
    ),
  );
  return drawBotNames(seats);
}

/** A lobby seat a newcomer can take: empty, or held by a bot (people replace bots). */
const isOpenSeat = (slot: Doc<"rooms">["seats"][number] | undefined) =>
  slot !== undefined && slot.kind !== "human";

/**
 * Sits the player at the table. `seat` picks a side (partner or rival of the host);
 * without it, the first open seat is used, partner seat first.
 */
export const join = mutation({
  args: { token: v.string(), code: v.string(), seat: v.optional(v.number()) },
  handler: async (ctx, { token, code, seat: wanted }) => {
    const player = await requirePlayer(ctx, token);
    const room = await roomByCode(ctx, code);
    if (seatOfPlayer(room, player._id) !== -1) return room.code;
    requireLobby(room);
    const seat =
      wanted !== undefined
        ? isOpenSeat(room.seats[wanted])
          ? wanted
          : undefined
        : (JOIN_ORDER.find((s) => room.seats[s]?.kind === "empty") ??
          JOIN_ORDER.find((s) => isOpenSeat(room.seats[s])));
    if (seat === undefined)
      throw new ConvexError({ code: wanted !== undefined ? "SEAT_TAKEN" : "ROOM_FULL" });
    const seats = [...room.seats];
    seats[seat] = { kind: "human", playerId: player._id, name: player.name };
    await ctx.db.patch(room._id, { seats });
    return room.code;
  },
});

/**
 * A person joins a game in progress by taking a bot's seat: they get that bot's hand and play
 * from the next decision on. A paused table (nobody was online) resumes.
 */
export const replaceBot = mutation({
  args: { token: v.string(), code: v.string(), seat: v.number() },
  handler: async (ctx, { token, code, seat }) => {
    const player = await requirePlayer(ctx, token);
    const room = await roomByCode(ctx, code);
    if (room.status !== "playing" || !room.gameId) throw new ConvexError({ code: "ROOM_NOT_PLAYING" });
    if (seatOfPlayer(room, player._id) !== -1) return room.gameId;
    if (room.seats[seat]?.kind !== "bot") throw new ConvexError({ code: "SEAT_TAKEN" });

    const seats = [...room.seats];
    seats[seat] = { kind: "human", playerId: player._id, name: player.name };
    await ctx.db.patch(room._id, { seats });
    await touchPresence(ctx, player._id);
    await recordGameStart(ctx, [player._id]);

    const game = await ctx.db.get(room.gameId);
    if (!game) throw new ConvexError({ code: "GAME_NOT_FOUND" });
    const takeover = game.takeover.map((t, i) => (i === seat ? false : t));
    const botNames = game.botNames ? namesAfterJoin(game.botNames, seat, player.name) : undefined;
    await ctx.db.patch(game._id, { takeover, paused: false, ...(botNames ? { botNames } : {}) });
    // A bot turn already scheduled for this seat now does nothing; schedule what comes next
    // (their absence check if it's their turn, or the next bot turn if the table was paused).
    const state = readState(game);
    if (state.status === "playing" && (game.paused || state.round.turnSeat === seat)) {
      await scheduleNextStep(ctx, { ...game, takeover, paused: false }, { ...room, seats });
    }
    return room.gameId;
  },
});

type Slot = Doc<"rooms">["seats"][number];
const isSeatIndex = (n: number) => Number.isInteger(n) && n >= 0 && n < 4;

/** Swaps what's in two seats (a person, a bot or nothing), so nobody is lost along the way. */
function swapped(seats: Slot[], from: number, to: number): Slot[] {
  const next = [...seats];
  next[from] = seats[to] as Slot;
  next[to] = seats[from] as Slot;
  return next;
}

/** Older app versions: the viewer moves to an open seat (a bot there takes the old one). */
export const takeSeat = mutation({
  args: { token: v.string(), code: v.string(), seat: v.number() },
  handler: async (ctx, { token, code, seat }) => {
    const player = await requirePlayer(ctx, token);
    const room = await roomByCode(ctx, code);
    requireLobby(room);
    const current = seatOfPlayer(room, player._id);
    if (current === -1) throw new ConvexError({ code: "NOT_SEATED" });
    if (!isOpenSeat(room.seats[seat])) throw new ConvexError({ code: "SEAT_TAKEN" });
    await ctx.db.patch(room._id, { seats: swapped(room.seats, current, seat) });
  },
});

/**
 * Lobby: moves what's in seat `from` to seat `to`, swapping the two. Anyone moves themselves
 * to a seat without a person; the host arranges everyone, people included.
 */
export const moveSeat = mutation({
  args: { token: v.string(), code: v.string(), from: v.number(), to: v.number() },
  handler: async (ctx, { token, code, from, to }) => {
    const player = await requirePlayer(ctx, token);
    const room = await roomByCode(ctx, code);
    requireLobby(room);
    if (!isSeatIndex(from) || !isSeatIndex(to) || from === to) return;
    const mine = seatOfPlayer(room, player._id);
    if (mine === -1) throw new ConvexError({ code: "NOT_SEATED" });
    if (room.hostPlayerId !== player._id) {
      if (from !== mine) throw new ConvexError({ code: "HOST_ONLY" });
      if (!isOpenSeat(room.seats[to])) throw new ConvexError({ code: "SEAT_TAKEN" });
    }
    await ctx.db.patch(room._id, { seats: swapped(room.seats, from, to) });
  },
});

/** Lobby, host only: takes a person off the table. They can sit again from the link. */
export const removePlayer = mutation({
  args: { token: v.string(), code: v.string(), seat: v.number() },
  handler: async (ctx, { token, code, seat }) => {
    const player = await requirePlayer(ctx, token);
    const room = await roomByCode(ctx, code);
    requireHost(room, player);
    requireLobby(room);
    const slot = room.seats[seat];
    // The host leaves with "Sair da mesa", never by removing themselves.
    if (slot?.kind !== "human" || slot.playerId === room.hostPlayerId) return;
    const seats = [...room.seats];
    seats[seat] = { kind: "empty" };
    await ctx.db.patch(room._id, { seats });
  },
});

export const setBot = mutation({
  args: { token: v.string(), code: v.string(), seat: v.number(), bot: v.boolean() },
  handler: async (ctx, { token, code, seat, bot }) => {
    const player = await requirePlayer(ctx, token);
    const room = await roomByCode(ctx, code);
    requireHost(room, player);
    requireLobby(room);
    const slot = room.seats[seat];
    if (!slot || slot.kind === "human") throw new ConvexError({ code: "SEAT_TAKEN" });
    const seats = [...room.seats];
    seats[seat] = bot ? { kind: "bot" } : { kind: "empty" };
    await ctx.db.patch(room._id, { seats });
  },
});

export const fillWithBots = mutation({
  args: { token: v.string(), code: v.string() },
  handler: async (ctx, { token, code }) => {
    const player = await requirePlayer(ctx, token);
    const room = await roomByCode(ctx, code);
    requireHost(room, player);
    requireLobby(room);
    await ctx.db.patch(room._id, {
      seats: room.seats.map((s) => (s.kind === "empty" ? { kind: "bot" as const } : s)),
    });
  },
});

export const leave = mutation({
  args: { token: v.string(), code: v.string() },
  handler: async (ctx, { token, code }) => {
    const player = await requirePlayer(ctx, token);
    const room = await roomByCode(ctx, code);
    requireLobby(room);
    const seat = seatOfPlayer(room, player._id);
    if (seat === -1) return;
    const seats = [...room.seats];
    seats[seat] = { kind: "empty" };
    const nextHost = seats.find((s) => s.kind === "human");
    await ctx.db.patch(room._id, {
      seats,
      hostPlayerId:
        room.hostPlayerId === player._id && nextHost?.kind === "human"
          ? nextHost.playerId
          : room.hostPlayerId,
    });
  },
});

export const start = mutation({
  args: { token: v.string(), code: v.string() },
  handler: async (ctx, { token, code }) => {
    const player = await requirePlayer(ctx, token);
    const room = await roomByCode(ctx, code);
    requireHost(room, player);
    requireLobby(room);
    if (room.seats.some((s) => s.kind === "empty")) throw new ConvexError({ code: "SEATS_EMPTY" });
    // The host is here now: bots must not see an empty table and pause on the first turn.
    await touchPresence(ctx, player._id);

    const seed = `${room.code}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
    const state = createGame(seed);
    const gameId = await ctx.db.insert("games", {
      roomId: room._id,
      state: storedState(state),
      version: state.version,
      takeover: [false, false, false, false],
      botNames: await drawNamesFor(ctx, room),
      lastActionAt: Date.now(),
    });
    await ctx.db.patch(room._id, { status: "playing", gameId });
    await recordGameStart(ctx, peopleAt(room));
    const game = (await ctx.db.get(gameId)) as Doc<"games">;
    await scheduleNextStep(ctx, game, { ...room, status: "playing", gameId });
    return gameId;
  },
});

/**
 * After a game ends, anyone seated starts a new one at the same table, with the same people
 * and bots. Everyone still on the old game follows `currentGameId` to the new one.
 */
export const rematch = mutation({
  args: { token: v.string(), gameId: v.id("games") },
  handler: async (ctx, { token, gameId }) => {
    const player = await requirePlayer(ctx, token);
    const game = await ctx.db.get(gameId);
    if (!game) throw new ConvexError({ code: "GAME_NOT_FOUND" });
    const room = (await ctx.db.get(game.roomId)) as Doc<"rooms">;
    if (seatOfPlayer(room, player._id) === -1) throw new ConvexError({ code: "NOT_SEATED" });
    // Someone else already started it: just follow.
    if (room.gameId && room.gameId !== gameId) return room.gameId;
    if (readState(game).status !== "gameOver") throw new ConvexError({ code: "GAME_NOT_OVER" });

    await touchPresence(ctx, player._id);
    const seed = `${room.code}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
    const state = createGame(seed);
    const newGameId = await ctx.db.insert("games", {
      roomId: room._id,
      state: storedState(state),
      version: state.version,
      takeover: [false, false, false, false],
      botNames: await drawNamesFor(ctx, room),
      lastActionAt: Date.now(),
    });
    const playing = { ...room, status: "playing" as const, gameId: newGameId };
    await ctx.db.patch(room._id, { status: "playing", gameId: newGameId });
    await recordGameStart(ctx, peopleAt(room));
    await scheduleNextStep(ctx, (await ctx.db.get(newGameId)) as Doc<"games">, playing);
    return newGameId;
  },
});

/** Lobby view of a room, or null when the code doesn't match any room. */
export const get = query({
  args: { token: v.string(), code: v.string() },
  handler: async (ctx, { token, code }) => {
    const player = await requirePlayer(ctx, token);
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", code.toUpperCase()))
      .unique();
    if (!room) return null;
    const seats = await Promise.all(
      room.seats.map(async (slot) => {
        if (slot.kind !== "human") return { kind: slot.kind, name: null, isMe: false, isHost: false };
        const p = await ctx.db.get(slot.playerId);
        return {
          kind: slot.kind,
          name: p?.name ?? "?",
          isMe: slot.playerId === player._id,
          isHost: slot.playerId === room.hostPlayerId,
        };
      }),
    );
    const host = await ctx.db.get(room.hostPlayerId);
    return {
      hostName: host?.name ?? "?",
      code: room.code,
      status: room.status,
      gameId: room.gameId ?? null,
      isHost: room.hostPlayerId === player._id,
      mySeat: seatOfPlayer(room, player._id),
      seats,
    };
  },
});
