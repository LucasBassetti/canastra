import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";

/** Games with no action for this long are deleted, with their room. */
export const STALE_AFTER_MS = 2 * 24 * 60 * 60 * 1000;
/** Documents touched per run; a bigger backlog continues in a follow-up run. */
const BUDGET = 1500;

/**
 * Daily cleanup (see crons.ts): deletes games with no action in the last 2 days, with their
 * events, draft and room, plus lobby rooms that never started a game in that time. Players
 * (names) stay. Deleting also costs database I/O, so it runs in small batches.
 */
export const deleteOldGames = internalMutation({
  args: { now: v.optional(v.number()) },
  handler: async (ctx, { now = Date.now() }) => {
    const cutoff = now - STALE_AFTER_MS;
    let budget = BUDGET;
    let games = 0;
    let rooms = 0;

    const stale = await ctx.db
      .query("games")
      .withIndex("by_last_action", (q) => q.lt("lastActionAt", cutoff))
      .take(50);
    for (const game of stale) {
      // Games from before lastActionAt existed: judge them by when they were created.
      if (game.lastActionAt === undefined && game._creationTime >= cutoff) continue;
      if (budget <= 0) break;
      const done = await deleteGame(ctx, game, budget);
      budget -= done.used;
      if (!done.finished) break;
      games++;
      const room = await ctx.db.get(game.roomId);
      if (room && (room.gameId === undefined || room.gameId === game._id)) {
        await deleteRoom(ctx, room._id);
        rooms++;
      }
    }

    // Lobbies abandoned before a game ever started.
    if (budget > 0) {
      const oldRooms = await ctx.db
        .query("rooms")
        .withIndex("by_creation_time", (q) => q.lt("_creationTime", cutoff))
        .take(Math.min(budget, 200));
      for (const room of oldRooms) {
        if (room.status !== "lobby" && room.gameId && (await ctx.db.get(room.gameId))) continue;
        await deleteRoom(ctx, room._id);
        rooms++;
        budget--;
      }
    }

    // Continue only while there's progress, so a page of skipped games can't loop forever.
    const more = budget <= 0 || (stale.length === 50 && games > 0);
    if (more) await ctx.scheduler.runAfter(0, internal.cleanup.deleteOldGames, { now });
    return { games, rooms, more };
  },
});

/** Deletes a game's rows, then the game itself once nothing is left. */
export async function deleteGame(ctx: MutationCtx, game: Doc<"games">, budget: number) {
  let used = 0;
  const gameId: Id<"games"> = game._id;
  const events = await ctx.db
    .query("gameEvents")
    .withIndex("by_game_round", (q) => q.eq("gameId", gameId))
    .take(budget);
  for (const row of events) await ctx.db.delete(row._id);
  used += events.length;
  if (events.length === budget) return { used, finished: false };

  for (const table of ["drafts", "gameActions"] as const) {
    const rows = await ctx.db
      .query(table)
      .withIndex("by_game", (q) => q.eq("gameId", gameId))
      .take(100);
    for (const row of rows) await ctx.db.delete(row._id);
    used += rows.length;
  }
  await ctx.db.delete(gameId);
  return { used: used + 1, finished: true };
}

/** Deletes a room with the join requests made for it. */
export async function deleteRoom(ctx: MutationCtx, roomId: Id<"rooms">) {
  const requests = await ctx.db
    .query("joinRequests")
    .withIndex("by_room", (q) => q.eq("roomId", roomId))
    .collect();
  for (const r of requests) await ctx.db.delete(r._id);
  await ctx.db.delete(roomId);
}
