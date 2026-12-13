import { ConvexError } from "convex/values";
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

/**
 * Player stats, one small write per person: `started` counts a game they sit down to,
 * `roundEnded` a round that just ended, `completed` a game that reached the end. Every call
 * stamps when they last played.
 */
export async function recordPlay(
  ctx: MutationCtx,
  players: Id<"players">[],
  event: { started?: boolean; roundEnded?: boolean; completed?: boolean },
) {
  const now = Date.now();
  for (const id of players) {
    const player = await ctx.db.get(id);
    if (!player) continue;
    await ctx.db.patch(id, {
      lastPlayedAt: now,
      ...(event.started ? { gamesPlayed: (player.gamesPlayed ?? 0) + 1 } : {}),
      ...(event.roundEnded ? { roundsPlayed: (player.roundsPlayed ?? 0) + 1 } : {}),
      ...(event.completed ? { gamesCompleted: (player.gamesCompleted ?? 0) + 1 } : {}),
    });
  }
}
