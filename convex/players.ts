import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { NAME_MAX_LENGTH, playerByToken, requirePlayer, touchPresence } from "./lib";

/** Creates the anonymous player for this device token, or renames it. */
export const upsert = mutation({
  args: { token: v.string(), name: v.string() },
  handler: async (ctx, { token, name }) => {
    const clean = name.trim().slice(0, NAME_MAX_LENGTH);
    if (clean.length === 0) throw new ConvexError({ code: "NAME_REQUIRED" });
    if (token.length < 16) throw new ConvexError({ code: "BAD_TOKEN" });
    const existing = await playerByToken(ctx, token);
    if (existing) {
      await ctx.db.patch(existing._id, { name: clean });
      return existing._id;
    }
    return ctx.db.insert("players", { token, name: clean });
  },
});

export const me = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const player = await playerByToken(ctx, token);
    return player ? { id: player._id, name: player.name } : null;
  },
});

/** Called every ~20s by open clients; lets the server tell absent players apart. */
export const heartbeat = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const player = await requirePlayer(ctx, token);
    await touchPresence(ctx, player._id);
  },
});
