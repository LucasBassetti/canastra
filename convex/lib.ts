import { ConvexError } from "convex/values";
import { roundStats } from "../engine/stats";
import type { GameState, Seat } from "../engine/types";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";

export const NAME_MAX_LENGTH = 20;

export async function playerByToken(ctx: QueryCtx, token: string): Promise<Doc<"players"> | null> {
  return ctx.db
    .query("players")
    .withIndex("by_token", (q) => q.eq("token", token))
    .unique();
}

export async function requirePlayer(ctx: QueryCtx, token: string): Promise<Doc<"players">> {
  const player = await playerByToken(ctx, token);
  if (!player) throw new ConvexError({ code: "UNKNOWN_PLAYER" });
  return player;
}

export async function roomByCode(ctx: QueryCtx, code: string): Promise<Doc<"rooms">> {
  const room = await ctx.db
    .query("rooms")
    .withIndex("by_code", (q) => q.eq("code", code.toUpperCase()))
    .unique();
  if (!room) throw new ConvexError({ code: "ROOM_NOT_FOUND" });
  return room;
}

export function seatOfPlayer(room: Doc<"rooms">, playerId: Id<"players">): number {
  return room.seats.findIndex((s) => s.kind === "human" && s.playerId === playerId);
}

/** Marks the player as seen now. Returns whether they were already online before this. */
export async function touchPresence(ctx: MutationCtx, playerId: Id<"players">): Promise<boolean> {
  const existing = await ctx.db
    .query("presence")
    .withIndex("by_player", (q) => q.eq("playerId", playerId))
    .unique();
  const now = Date.now();
  if (existing) await ctx.db.patch(existing._id, { lastSeenAt: now });
  else await ctx.db.insert("presence", { playerId, lastSeenAt: now });
  return existing !== null && now - existing.lastSeenAt < ONLINE_WINDOW_MS;
}

/** Heartbeats come every 30s; two missed ones in a row mean the player is gone. */
export const ONLINE_WINDOW_MS = 75_000;

export async function isOnline(ctx: QueryCtx, playerId: Id<"players">): Promise<boolean> {
  const presence = await ctx.db
    .query("presence")
    .withIndex("by_player", (q) => q.eq("playerId", playerId))
    .unique();
  return presence !== null && Date.now() - presence.lastSeenAt < ONLINE_WINDOW_MS;
}

/** The people seated at a table (bots excluded). */
export const peopleAt = (room: Doc<"rooms">): Id<"players">[] =>
  room.seats.flatMap((slot) => (slot.kind === "human" ? [slot.playerId] : []));

/** Player stats: a game they sit down to (start, rematch, or a bot's seat mid-game). */
export async function recordGameStart(ctx: MutationCtx, players: Id<"players">[]) {
  const now = Date.now();
  for (const id of players) {
    const player = await ctx.db.get(id);
    if (!player) continue;
    await ctx.db.patch(id, { lastPlayedAt: now, gamesPlayed: (player.gamesPlayed ?? 0) + 1 });
  }
}

/**
 * Player stats when a round ends (and the game, on its last round): one small write per
 * person seated, with everything the round added (see roundStats).
 */
export async function recordRoundEnd(ctx: MutationCtx, room: Doc<"rooms">, state: GameState) {
  const now = Date.now();
  for (const [seat, slot] of room.seats.entries()) {
    if (slot.kind !== "human") continue;
    const player = await ctx.db.get(slot.playerId);
    if (!player) continue;
    const r = roundStats(state, seat as Seat);
    const streak = r.won ? (player.winStreak ?? 0) + 1 : 0;
    await ctx.db.patch(player._id, {
      lastPlayedAt: now,
      roundsPlayed: (player.roundsPlayed ?? 0) + 1,
      pointsTotal: (player.pointsTotal ?? 0) + r.points,
      bestRound: Math.max(player.bestRound ?? r.points, r.points),
      goOuts: (player.goOuts ?? 0) + (r.wentOut ? 1 : 0),
      cleanCanastas: (player.cleanCanastas ?? 0) + r.cleanCanastas,
      dirtyCanastas: (player.dirtyCanastas ?? 0) + r.dirtyCanastas,
      ...(r.gameCompleted
        ? {
            gamesCompleted: (player.gamesCompleted ?? 0) + 1,
            gamesWon: (player.gamesWon ?? 0) + (r.won ? 1 : 0),
            winStreak: streak,
            bestWinStreak: Math.max(player.bestWinStreak ?? 0, streak),
          }
        : {}),
    });
  }
}
