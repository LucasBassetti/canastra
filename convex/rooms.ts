import { ConvexError, v } from "convex/values";
import { createGame } from "../engine/game";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { type MutationCtx, mutation, query } from "./_generated/server";
import { drawBotNames, namesAfterJoin } from "./botNames";
import { readState, storedState } from "./gameStore";
import { scheduleNextStep } from "./games";
import {
  ONLINE_WINDOW_MS,
  peopleAt,
  playerByToken,
  recordGameStart,
  requirePlayer,
  roomByCode,
  seatOfPlayer,
  touchPresence,
} from "./lib";
import { stopTableVoice } from "./voice";

/**
 * Delay before telling subscribed devices about a new table, for app versions that create it
 * without asking whether it's open: the host gets a moment to close it.
 */
const TABLE_NOTICE_DELAY_MS = 20_000;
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

export const setVoiceEnabled = mutation({
  args: { token: v.string(), code: v.string(), gameId: v.id("games"), enabled: v.boolean() },
  handler: async (ctx, { token, code, gameId, enabled }) => {
    const player = await requirePlayer(ctx, token);
    const room = await roomByCode(ctx, code);
    requireHost(room, player);
    if (room.status !== "playing" || room.gameId !== gameId)
      throw new ConvexError({ code: "ROOM_NOT_PLAYING" });
    await ctx.db.patch(room._id, { voiceDisabled: !enabled });
    if (!enabled) await stopTableVoice(ctx, gameId);
  },
});

export const create = mutation({
  args: { token: v.string(), private: v.optional(v.boolean()) },
  handler: async (ctx, { token, private: isPrivate }) => {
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
    const roomId = await ctx.db.insert("rooms", {
      code,
      hostPlayerId: player._id,
      seats: [
        { kind: "human", playerId: player._id, name: player.name },
        { kind: "empty" },
        { kind: "empty" },
        { kind: "empty" },
      ],
      status: "lobby",
      ...(isPrivate ? { private: true } : {}),
    });
    if (!isPrivate) {
      const delay = isPrivate === undefined ? TABLE_NOTICE_DELAY_MS : 0;
      await ctx.scheduler.runAfter(delay, internal.pushSend.sendTableNotice, { roomId });
    }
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
    await ctx.db.patch(room._id, { seats, idle: false });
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
      isPrivate: room.private === true,
      announced: room.announced === true,
      mySeat: seatOfPlayer(room, player._id),
      seats,
    };
  },
});

// ------------------------------------------------------------------ open tables

/** A lobby nobody started for this long is no longer offered in the list. */
const LOBBY_LISTED_MS = 3 * 60 * 60 * 1000;
/** A game with no move for this long is no longer offered in the list. */
const GAME_LISTED_MS = 10 * 60 * 1000;
/** A request the host didn't answer for this long counts as gone. */
export const REQUEST_TTL_MS = 10 * 60 * 1000;

const openSeats = (room: Doc<"rooms">) => room.seats.filter((s) => s.kind !== "human").length;

/**
 * Host only, lobby or game: public tables show in the open tables list (the default). Opening a
 * private table before the game starts announces it, once per table.
 */
export const setPrivate = mutation({
  args: { token: v.string(), code: v.string(), private: v.boolean() },
  handler: async (ctx, { token, code, private: isPrivate }) => {
    const player = await requirePlayer(ctx, token);
    const room = await roomByCode(ctx, code);
    requireHost(room, player);
    await ctx.db.patch(room._id, { private: isPrivate });
    if (room.private && !isPrivate && !room.announced && room.status === "lobby")
      await ctx.scheduler.runAfter(0, internal.pushSend.sendTableNotice, { roomId: room._id });
  },
});

/**
 * Public tables being set up or played: the host's name, how many people sit there and whether
 * a seat is free (empty, or a bot's). The code isn't sent: people ask to sit and the host lets
 * them in, except at their own table.
 */
export const listOpen = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const player = await requirePlayer(ctx, token);
    const now = Date.now();
    const rooms = [
      ...(await ctx.db
        .query("rooms")
        .withIndex("by_status", (q) => q.eq("status", "lobby"))
        .order("desc")
        .take(30)),
      ...(await ctx.db
        .query("rooms")
        .withIndex("by_status", (q) => q.eq("status", "playing"))
        .order("desc")
        .take(30)),
    ].filter(
      (r) =>
        !r.private &&
        !r.idle &&
        (r.status === "playing" || now - r._creationTime < LOBBY_LISTED_MS) &&
        r.seats.some((s) => s.kind === "human"),
    );
    // Only tables in use right now, judged per table (someone online elsewhere doesn't count):
    // a lobby with a recent heartbeat from it, or a game with a recent move that isn't paused.
    // The device loads this once and refreshes it now and then, so it doesn't re-run on
    // every move or heartbeat.
    const active = [];
    for (const room of rooms) {
      if (room.status === "lobby") {
        if (room.activeAt !== undefined && now - room.activeAt < ONLINE_WINDOW_MS) active.push(room);
        continue;
      }
      const game = room.gameId ? await ctx.db.get(room.gameId) : null;
      if (game && !game.paused && now - (game.lastActionAt ?? 0) < GAME_LISTED_MS) active.push(room);
    }
    const mine = await ctx.db
      .query("joinRequests")
      .withIndex("by_player", (q) => q.eq("playerId", player._id))
      .collect();
    return active
      .map((room) => {
        const people = room.seats.filter((s) => s.kind === "human");
        const host = people.find((s) => s.kind === "human" && s.playerId === room.hostPlayerId);
        const mySeat = seatOfPlayer(room, player._id);
        const seated = mySeat !== -1;
        // Blue is the viewer's team at their own table and the host's team at any other, like
        // the table and the choose-a-side screen.
        const blueSeat = seated ? mySeat : Math.max(0, seatOfPlayer(room, room.hostPlayerId));
        const namesAt = (seats: number[]) =>
          seats.flatMap((i) => {
            const slot = room.seats[i % 4];
            return slot?.kind === "human" ? [slot.name ?? "?"] : [];
          });
        const request = mine.find((r) => r.roomId === room._id && now - r._creationTime < REQUEST_TTL_MS);
        return {
          roomId: room._id,
          hostName: (host?.kind === "human" ? host.name : undefined) ?? "?",
          people: people.length,
          /** The people on each side (bots left out). */
          teams: {
            blue: namesAt([blueSeat, blueSeat + 2]),
            red: namesAt([blueSeat + 1, blueSeat + 3]),
          },
          playing: room.status === "playing",
          hasSeat: openSeats(room) > 0,
          // Their own table: no need to ask.
          code: seated ? room.code : null,
          requested: request?.status === "pending",
        };
      })
      .sort((a, b) => Number(b.hasSeat) - Number(a.hasSeat));
  },
});

/** Asks the host of a public table for a seat. Returns the request to follow. */
export const requestJoin = mutation({
  args: { token: v.string(), roomId: v.id("rooms") },
  handler: async (ctx, { token, roomId }) => {
    const player = await requirePlayer(ctx, token);
    const room = await ctx.db.get(roomId);
    if (!room || room.status === "finished" || room.private)
      throw new ConvexError({ code: "ROOM_NOT_FOUND" });
    if (openSeats(room) === 0) throw new ConvexError({ code: "ROOM_FULL" });
    const now = Date.now();
    const earlier = (
      await ctx.db
        .query("joinRequests")
        .withIndex("by_player", (q) => q.eq("playerId", player._id))
        .collect()
    ).filter((r) => r.roomId === roomId);
    const pending = earlier.find((r) => r.status === "pending" && now - r._creationTime < REQUEST_TTL_MS);
    if (pending) return pending._id;
    for (const r of earlier) await ctx.db.delete(r._id);
    return await ctx.db.insert("joinRequests", {
      roomId,
      hostPlayerId: room.hostPlayerId,
      playerId: player._id,
      name: player.name,
      status: "pending",
    });
  },
});

/** The asker follows their request: once approved, the table's code to sit with. */
export const myRequest = query({
  args: { token: v.string(), requestId: v.id("joinRequests") },
  handler: async (ctx, { token, requestId }) => {
    const player = await requirePlayer(ctx, token);
    const request = await ctx.db.get(requestId);
    if (!request || request.playerId !== player._id) return null;
    const room = await ctx.db.get(request.roomId);
    if (!room || room.status === "finished") return { status: "gone" as const, code: null };
    if (request.status === "pending" && Date.now() - request._creationTime >= REQUEST_TTL_MS)
      return { status: "gone" as const, code: null };
    return { status: request.status, code: request.status === "approved" ? room.code : null };
  },
});

export const cancelRequest = mutation({
  args: { token: v.string(), requestId: v.id("joinRequests") },
  handler: async (ctx, { token, requestId }) => {
    const player = await requirePlayer(ctx, token);
    const request = await ctx.db.get(requestId);
    if (request && request.playerId === player._id) await ctx.db.delete(requestId);
  },
});

/** For the host, wherever they are in the app: people waiting for an answer. */
export const pendingRequests = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    // Shown on every screen, also before the device registers: no player, no requests.
    const player = await playerByToken(ctx, token);
    if (!player) return [];
    const now = Date.now();
    const pending = await ctx.db
      .query("joinRequests")
      .withIndex("by_host_status", (q) => q.eq("hostPlayerId", player._id).eq("status", "pending"))
      .take(10);
    return pending
      .filter((r) => now - r._creationTime < REQUEST_TTL_MS)
      .map((r) => ({ requestId: r._id, name: r.name }));
  },
});

/** The host lets someone in (they then pick a free seat) or refuses. */
export const answerRequest = mutation({
  args: { token: v.string(), requestId: v.id("joinRequests"), approve: v.boolean() },
  handler: async (ctx, { token, requestId, approve }) => {
    const player = await requirePlayer(ctx, token);
    const request = await ctx.db.get(requestId);
    if (!request || request.hostPlayerId !== player._id || request.status !== "pending") return;
    await ctx.db.patch(requestId, { status: approve ? "approved" : "refused" });
  },
});
