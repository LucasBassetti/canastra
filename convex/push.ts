import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, mutation, query } from "./_generated/server";
import { requirePlayer } from "./lib";

/** A device gets at most one new-table notice in this time. */
export const NOTICE_EVERY_MS = 30 * 60 * 1000;
/** A game with a move this recent means its people are busy playing: no notice for them. */
const PLAYING_MS = 10 * 60 * 1000;

/** The key devices subscribe with (public by design), or null when notices aren't set up. */
export const publicKey = query({
  args: {},
  handler: async () => process.env.VAPID_PUBLIC_KEY ?? null,
});

/** Saves (or moves to this player) a device's notification subscription. */
export const subscribe = mutation({
  args: { token: v.string(), endpoint: v.string(), p256dh: v.string(), auth: v.string() },
  handler: async (ctx, { token, endpoint, p256dh, auth }) => {
    const player = await requirePlayer(ctx, token);
    const existing = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", endpoint))
      .unique();
    if (!existing) {
      await ctx.db.insert("pushSubscriptions", { playerId: player._id, endpoint, p256dh, auth });
      return;
    }
    // Re-sent each time the home screen opens: write only when something changed.
    if (existing.playerId !== player._id || existing.p256dh !== p256dh || existing.auth !== auth) {
      await ctx.db.patch(existing._id, { playerId: player._id, p256dh, auth });
    }
  },
});

export const unsubscribe = mutation({
  args: { token: v.string(), endpoint: v.string() },
  handler: async (ctx, { token, endpoint }) => {
    await requirePlayer(ctx, token);
    const existing = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", endpoint))
      .unique();
    if (existing) await ctx.db.delete(existing._id);
  },
});

/**
 * Who to tell that a table was created, and what: everyone subscribed except the host, people
 * busy in a game, and devices told in the last NOTICE_EVERY_MS. Null when the table went
 * private, ended, was already announced, or nobody is left. Stamps the table and the devices
 * it returns.
 */
export const prepareTableNotice = internalMutation({
  args: { roomId: v.id("rooms") },
  handler: async (ctx, { roomId }) => {
    const room = await ctx.db.get(roomId);
    if (!room || room.private || room.announced || room.status === "finished") return null;
    const host = room.seats.find((s) => s.kind === "human" && s.playerId === room.hostPlayerId);
    const hostName =
      host?.kind === "human" ? (host.name ?? (await ctx.db.get(room.hostPlayerId))?.name) : null;

    const now = Date.now();
    const busy = new Set<Id<"players">>([room.hostPlayerId]);
    for (const playing of await ctx.db
      .query("rooms")
      .withIndex("by_status", (q) => q.eq("status", "playing"))
      .order("desc")
      .take(50)) {
      const game = playing.gameId ? await ctx.db.get(playing.gameId) : null;
      if (!game || game.paused || now - (game.lastActionAt ?? 0) > PLAYING_MS) continue;
      for (const slot of playing.seats) if (slot.kind === "human") busy.add(slot.playerId);
    }

    const targets = [];
    for (const sub of await ctx.db.query("pushSubscriptions").take(500)) {
      if (busy.has(sub.playerId)) continue;
      if (sub.lastNoticeAt !== undefined && now - sub.lastNoticeAt < NOTICE_EVERY_MS) continue;
      await ctx.db.patch(sub._id, { lastNoticeAt: now });
      targets.push({ id: sub._id, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth });
    }
    if (targets.length === 0) return null;
    await ctx.db.patch(roomId, { announced: true });
    return {
      title: `${hostName ?? "Alguém"} acabou de criar uma mesa`,
      body: "Toque pra entrar",
      url: `/sala/${room.code}`,
      tag: `mesa-${room.code}`,
      targets,
    };
  },
});

/** Subscriptions the push service says are gone (app removed, permission revoked). */
export const dropSubscriptions = internalMutation({
  args: { ids: v.array(v.id("pushSubscriptions")) },
  handler: async (ctx, { ids }) => {
    for (const id of ids) if (await ctx.db.get(id)) await ctx.db.delete(id);
  },
});
