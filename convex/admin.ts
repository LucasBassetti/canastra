import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { deleteGame, deleteRoom } from "./cleanup";
import { isOnline } from "./lib";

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
      joinRequests: 0,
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

    for (const table of [
      "gameEvents",
      "gameActions",
      "drafts",
      "joinRequests",
      "games",
      "rooms",
      "presence",
    ] as const) {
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

/**
 * Maintenance: removes players created by automated tests run against a deployment, and every
 * room (with its game) where all the people seated are such players. A listed player who is
 * seated in a room with anyone else is kept. Real people who happen to share a name lose
 * nothing: the app registers a device again from its saved name (useEnsurePlayer).
 *   npx convex run --prod admin:deleteTestData '{"names":["Teste","Ana","Beto","Nete"]}'
 */
export const deleteTestData = internalMutation({
  args: { names: v.array(v.string()) },
  handler: async (ctx, { names }) => {
    const players = await ctx.db.query("players").collect();
    const testIds = new Set(players.filter((p) => names.includes(p.name)).map((p) => p._id as string));
    let budget = 2000;
    let rooms = 0;
    let games = 0;

    const seatedElsewhere = new Set<string>();
    for (const room of await ctx.db.query("rooms").collect()) {
      const humans = room.seats.flatMap((s) => (s.kind === "human" ? [s.playerId as string] : []));
      const onlyTesters = humans.length > 0 && humans.every((id) => testIds.has(id));
      // Someone with a test-like name who is online right now is a real person playing: keep.
      const anyoneOnline = (
        await Promise.all(
          room.seats.map((slot) => (slot.kind === "human" ? isOnline(ctx, slot.playerId) : false)),
        )
      ).some(Boolean);
      if (!onlyTesters || anyoneOnline || budget <= 0) {
        for (const id of humans) seatedElsewhere.add(id);
        continue;
      }
      if (room.gameId) {
        const game = await ctx.db.get(room.gameId);
        if (game) {
          const done = await deleteGame(ctx, game, budget);
          budget -= done.used;
          if (!done.finished) {
            for (const id of humans) seatedElsewhere.add(id);
            continue;
          }
          games++;
        }
      }
      await deleteRoom(ctx, room._id);
      rooms++;
    }

    let removed = 0;
    for (const player of players) {
      if (!testIds.has(player._id) || seatedElsewhere.has(player._id)) continue;
      const presence = await ctx.db
        .query("presence")
        .withIndex("by_player", (q) => q.eq("playerId", player._id))
        .unique();
      if (presence) await ctx.db.delete(presence._id);
      await ctx.db.delete(player._id);
      removed++;
    }
    return { players: removed, rooms, games, done: budget > 0 };
  },
});

/**
 * Maintenance, run once per new stat: adds what was played before the stat existed (counted
 * by replaying database snapshots). Counts are added, bests keep the larger value and the
 * current win streak is set as given.
 *   npx convex run --prod admin:addPlayerStats '{"stats":[{"playerId":"…","games":3}]}'
 */
export const addPlayerStats = internalMutation({
  args: {
    stats: v.array(
      v.object({
        playerId: v.id("players"),
        games: v.optional(v.number()),
        completed: v.optional(v.number()),
        rounds: v.optional(v.number()),
        won: v.optional(v.number()),
        goOuts: v.optional(v.number()),
        cleanCanastas: v.optional(v.number()),
        dirtyCanastas: v.optional(v.number()),
        points: v.optional(v.number()),
        bestRound: v.optional(v.number()),
        winStreak: v.optional(v.number()),
        bestWinStreak: v.optional(v.number()),
        lastPlayedAt: v.optional(v.number()),
      }),
    ),
  },
  handler: async (ctx, { stats }) => {
    let updated = 0;
    for (const s of stats) {
      const p = await ctx.db.get(s.playerId);
      if (!p) continue;
      const add = (current: number | undefined, more: number | undefined) => (current ?? 0) + (more ?? 0);
      const best = (current: number | undefined, other: number | undefined) =>
        other === undefined ? current : current === undefined ? other : Math.max(current, other);
      await ctx.db.patch(p._id, {
        gamesPlayed: add(p.gamesPlayed, s.games),
        gamesCompleted: add(p.gamesCompleted, s.completed),
        roundsPlayed: add(p.roundsPlayed, s.rounds),
        gamesWon: add(p.gamesWon, s.won),
        goOuts: add(p.goOuts, s.goOuts),
        cleanCanastas: add(p.cleanCanastas, s.cleanCanastas),
        dirtyCanastas: add(p.dirtyCanastas, s.dirtyCanastas),
        pointsTotal: add(p.pointsTotal, s.points),
        bestRound: best(p.bestRound, s.bestRound),
        winStreak: s.winStreak ?? p.winStreak,
        bestWinStreak: best(p.bestWinStreak, s.bestWinStreak),
        lastPlayedAt: best(p.lastPlayedAt, s.lastPlayedAt),
      });
      updated++;
    }
    return { updated };
  },
});

/**
 * Maintenance: deletes the given player registrations, only those with no games played and no
 * seat or host role in any room. A device that still has the name saved registers again on its
 * own (useEnsurePlayer).
 *   npx convex run --prod admin:deletePlayers '{"ids":["…"]}'
 */
export const deletePlayers = internalMutation({
  args: { ids: v.array(v.id("players")) },
  handler: async (ctx, { ids }) => {
    const rooms = await ctx.db.query("rooms").collect();
    const inUse = new Set<string>(
      rooms.flatMap((r) => [
        r.hostPlayerId,
        ...r.seats.flatMap((s) => (s.kind === "human" ? [s.playerId] : [])),
      ]),
    );
    const deleted: string[] = [];
    const kept: string[] = [];
    for (const id of ids) {
      const player = await ctx.db.get(id);
      if (!player) continue;
      if ((player.gamesPlayed ?? 0) > 0 || inUse.has(id)) {
        kept.push(player.name);
        continue;
      }
      const presence = await ctx.db
        .query("presence")
        .withIndex("by_player", (q) => q.eq("playerId", id))
        .unique();
      if (presence) await ctx.db.delete(presence._id);
      await ctx.db.delete(id);
      deleted.push(player.name);
    }
    return { deleted, kept };
  },
});
