import { internalMutation } from "./_generated/server";

const BATCH = 400;
const SCHEDULED_SCAN = 300;

/**
 * Maintenance: deletes every room, game, game action and presence row, and cancels pending
 * bot turns and timers. Players (names, device tokens) stay. Internal, so only the CLI can call
 * it. Works in batches to stay under mutation limits; run until it reports `done: true`:
 *   npx convex run admin:wipeGameData            (dev)
 *   npx convex run --prod admin:wipeGameData     (production)
 */
export const wipeGameData = internalMutation({
  args: {},
  handler: async (ctx) => {
    let budget = BATCH;
    const counts = {
      scheduled: 0,
      gameEvents: 0,
      gameActions: 0,
      drafts: 0,
      games: 0,
      rooms: 0,
      presence: 0,
    };

    // Pending jobs are the newest ones; the table also keeps a long history of finished jobs.
    const recent = await ctx.db.system.query("_scheduled_functions").order("desc").take(SCHEDULED_SCAN);
    for (const job of recent) {
      if (job.state.kind !== "pending") continue;
      await ctx.scheduler.cancel(job._id);
      counts.scheduled++;
    }
    budget -= counts.scheduled;

    for (const table of ["gameEvents", "gameActions", "drafts", "games", "rooms", "presence"] as const) {
      if (budget <= 0) break;
      const docs = await ctx.db.query(table).take(budget);
      for (const doc of docs) await ctx.db.delete(doc._id);
      counts[table] = docs.length;
      budget -= docs.length;
    }

    const left =
      (await ctx.db.query("gameEvents").first()) ??
      (await ctx.db.query("drafts").first()) ??
      (await ctx.db.query("gameActions").first()) ??
      (await ctx.db.query("games").first()) ??
      (await ctx.db.query("rooms").first()) ??
      (await ctx.db.query("presence").first());
    return { ...counts, done: left === null };
  },
});
