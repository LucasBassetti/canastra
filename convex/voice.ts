import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  action,
  internalMutation,
  internalQuery,
  type MutationCtx,
  mutation,
  type QueryCtx,
  query,
} from "./_generated/server";
import { requirePlayer, roomByCode, seatOfPlayer } from "./lib";
import { checkUsage, credentials, type IceServer, status } from "./voiceUsage";

const tableArgs = { token: v.string(), code: v.string(), gameId: v.id("games") };
const joinArgs = { ...tableArgs, listener: v.optional(v.boolean()) };
type JoinArgs = { token: string; code: string; gameId: Id<"games"> };
const sessionArgs = { token: v.string(), id: v.id("voiceSessions") };
const lease = 100_000;

function canTalk(room: Doc<"rooms">, takeover: boolean[], seat: number) {
  return !takeover[seat] && room.seats.some((slot, i) => i !== seat && slot.kind === "human" && !takeover[i]);
}

async function member(ctx: QueryCtx, { token, code, gameId }: JoinArgs) {
  const player = await requirePlayer(ctx, token);
  const room = await roomByCode(ctx, code);
  const seat = seatOfPlayer(room, player._id);
  if (seat < 0 || room.gameId !== gameId || room.status !== "playing") throw new Error("Not playing here");
  if (room.voiceDisabled) return null;
  const game = await ctx.db.get(gameId);
  if (!game || !canTalk(room, game.takeover, seat)) return null;
  return { roomId: room._id, gameId, seat, playerId: player._id };
}

export const validate = internalQuery({ args: joinArgs, handler: member });

// Watch the small session index, not the game document that changes every turn.
export const active = query({
  args: tableArgs,
  handler: async (ctx, { token, code, gameId }) => {
    const sessions = await sessionsForGame(ctx, gameId);
    if (!sessions.some((s) => s.ready && !s.listener && s.expires > Date.now())) return false;
    const player = await requirePlayer(ctx, token);
    const room = await roomByCode(ctx, code);
    const seat = seatOfPlayer(room, player._id);
    return (
      seat >= 0 &&
      !room.voiceDisabled &&
      room.gameId === gameId &&
      room.status === "playing" &&
      !sessions.some((s) => s.seat === seat && !s.listener && s.expires > Date.now())
    );
  },
});

async function remove(ctx: MutationCtx, session: Doc<"voiceSessions">) {
  for (const signal of await ctx.db
    .query("voiceSignals")
    .withIndex("by_from", (q) => q.eq("from", session._id))
    .collect())
    await ctx.db.delete(signal._id);
  for (const signal of await ctx.db
    .query("voiceSignals")
    .withIndex("by_to", (q) => q.eq("to", session._id))
    .collect())
    await ctx.db.delete(signal._id);
  await ctx.db.delete(session._id);
  if (session.username)
    await ctx.scheduler.runAfter(0, internal.voiceUsage.revoke, { username: session.username });
}

async function sessionsForGame(ctx: QueryCtx, gameId: Id<"games">) {
  return ctx.db
    .query("voiceSessions")
    .withIndex("by_game", (q) => q.eq("gameId", gameId))
    .collect();
}

export async function stopTableVoice(ctx: MutationCtx, gameId: Id<"games">) {
  for (const session of await sessionsForGame(ctx, gameId)) await remove(ctx, session);
}

// Close affected calls at the transition instead of reading the large game on every voice update.
export async function stopVoiceOnTakeover(
  ctx: MutationCtx,
  room: Doc<"rooms">,
  gameId: Id<"games">,
  takeover: boolean[],
) {
  const sessions = await sessionsForGame(ctx, gameId);
  for (const session of sessions) if (!canTalk(room, takeover, session.seat)) await remove(ctx, session);
}

const quota = async (ctx: QueryCtx) => status(await ctx.db.query("voiceUsage").unique(), Date.now());

export const register = internalMutation({
  args: { ...joinArgs, username: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const player = await member(ctx, args);
    if (!player) return "solo" as const;
    const state = await quota(ctx);
    if (state !== "ok") return state;
    const sessions = await sessionsForGame(ctx, args.gameId);
    if (
      args.listener &&
      (!sessions.some((s) => s.ready && !s.listener && s.seat !== player.seat && s.expires > Date.now()) ||
        sessions.some((s) => s.seat === player.seat && !s.listener && s.expires > Date.now()))
    )
      return "solo" as const;
    for (const session of sessions)
      if (session.seat === player.seat || session.expires <= Date.now()) await remove(ctx, session);
    return ctx.db.insert("voiceSessions", {
      ...player,
      username: args.username,
      listener: args.listener,
      ready: false,
      expires: Date.now() + lease,
    });
  },
});

type JoinResult =
  | { status: "limit" | "unavailable" }
  | { status: "ok"; id: Id<"voiceSessions">; iceServers: IceServer[] };
export const join = action({
  args: joinArgs,
  handler: async (ctx, args): Promise<JoinResult> => {
    if (!(await ctx.runQuery(internal.voice.validate, args))) return { status: "unavailable" };
    try {
      const state = await checkUsage(ctx);
      if (state !== "ok") return { status: state === "limit" ? "limit" : "unavailable" };
      const iceServers = await credentials();
      const username = iceServers.find((s) => s.username)?.username;
      const id = await ctx.runMutation(internal.voice.register, { ...args, username });
      if (id === "limit" || id === "stale" || id === "solo") {
        if (username) await ctx.scheduler.runAfter(0, internal.voiceUsage.revoke, { username });
        return { status: id === "limit" ? "limit" : "unavailable" };
      }
      return { status: "ok", id, iceServers };
    } catch (err) {
      console.error("Voice unavailable", err instanceof Error ? err.message : "Unknown error");
      return { status: "unavailable" };
    }
  },
});

async function current(ctx: QueryCtx, token: string, id: Id<"voiceSessions">) {
  const session = await ctx.db.get(id);
  if (!session || session.expires <= Date.now()) return null;
  const player = await requirePlayer(ctx, token);
  const room = await ctx.db.get(session.roomId);
  if (
    player._id !== session.playerId ||
    !room ||
    room.voiceDisabled ||
    room.gameId !== session.gameId ||
    room.status !== "playing" ||
    seatOfPlayer(room, player._id) !== session.seat
  )
    return null;
  return session;
}

export const listen = query({
  args: sessionArgs,
  handler: async (ctx, { token, id }) => {
    const state = await quota(ctx);
    if (state !== "ok") return state;
    const me = await current(ctx, token, id);
    if (!me) return "ended" as const;
    const peers = await sessionsForGame(ctx, me.gameId);
    const signals = await ctx.db
      .query("voiceSignals")
      .withIndex("by_to", (q) => q.eq("to", id))
      .collect();
    return peers
      .filter((p) => p.ready && p._id !== id && p.expires > Date.now() && !(me.listener && p.listener))
      .map((p) => ({
        id: p._id,
        seat: p.seat,
        sdp: signals.find((s) => s.from === p._id)?.sdp || null,
      }));
  },
});

// One complete SDP (including ICE candidates) per direction. Lower seat offers.
export const signal = mutation({
  args: { ...sessionArgs, to: v.id("voiceSessions"), sdp: v.string() },
  handler: async (ctx, { token, id, to, sdp }) => {
    const me = await current(ctx, token, id);
    const peer = await ctx.db.get(to);
    if (
      !me?.ready ||
      !peer?.ready ||
      (me.listener && peer.listener) ||
      peer.gameId !== me.gameId ||
      id === to ||
      peer.expires <= Date.now() ||
      sdp.length > 16384 ||
      (await quota(ctx)) !== "ok"
    )
      return;
    const sent = await ctx.db
      .query("voiceSignals")
      .withIndex("by_from", (q) => q.eq("from", id))
      .collect();
    if (!sent.some((s) => s.to === to)) await ctx.db.insert("voiceSignals", { from: id, to, sdp });
  },
});

export const renew = mutation({
  args: { ...sessionArgs, ack: v.optional(v.array(v.id("voiceSessions"))), publish: v.optional(v.boolean()) },
  handler: async (ctx, { token, id, ack, publish }) => {
    const state = await quota(ctx);
    if (state !== "ok") return state;
    if (!(await current(ctx, token, id))) return "ended" as const;
    // Drop bulky SDP after delivery. Keep the row to prevent duplicate offers.
    if (ack?.length) {
      const inbox = await ctx.db
        .query("voiceSignals")
        .withIndex("by_to", (q) => q.eq("to", id))
        .collect();
      for (const signal of inbox) {
        if (signal.sdp && ack.includes(signal.from)) await ctx.db.patch(signal._id, { sdp: "" });
      }
    }
    await ctx.db.patch(id, { ready: true, expires: Date.now() + lease, ...(publish && { listener: false }) });
    return "ok" as const;
  },
});

export const leave = mutation({
  args: sessionArgs,
  handler: async (ctx, { token, id }) => {
    const session = await ctx.db.get(id);
    if (session && (await requirePlayer(ctx, token))._id === session.playerId) await remove(ctx, session);
  },
});

export const sweep = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!(await ctx.db.query("voiceSessions").first())) return;
    const state = await quota(ctx);
    const sessions = await ctx.db.query("voiceSessions").withIndex("by_expiry").take(50);
    for (const session of sessions) {
      if (state === "ok" && session.expires > Date.now()) {
        await ctx.scheduler.runAfter(0, internal.voiceUsage.refresh, {});
        return;
      }
      await remove(ctx, session);
    }
    if (sessions.length === 50) await ctx.scheduler.runAfter(0, internal.voice.sweep, {});
  },
});
