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

export async function touchPresence(ctx: MutationCtx, playerId: Id<"players">) {
  const existing = await ctx.db
    .query("presence")
    .withIndex("by_player", (q) => q.eq("playerId", playerId))
    .unique();
  if (existing) await ctx.db.patch(existing._id, { lastSeenAt: Date.now() });
  else await ctx.db.insert("presence", { playerId, lastSeenAt: Date.now() });
}

export const ONLINE_WINDOW_MS = 45_000;

export async function isOnline(ctx: QueryCtx, playerId: Id<"players">): Promise<boolean> {
  const presence = await ctx.db
    .query("presence")
    .withIndex("by_player", (q) => q.eq("playerId", playerId))
    .unique();
  return presence !== null && Date.now() - presence.lastSeenAt < ONLINE_WINDOW_MS;
}
