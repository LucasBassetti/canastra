import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { playValidator } from "./validators";

export const seatSlot = v.union(
  v.object({ kind: v.literal("empty") }),
  v.object({ kind: v.literal("human"), playerId: v.id("players") }),
  v.object({ kind: v.literal("bot") }),
);

export default defineSchema({
  // Anonymous players: the device keeps a secret token, the server maps it to a player.
  players: defineTable({
    token: v.string(),
    name: v.string(),
  }).index("by_token", ["token"]),

  rooms: defineTable({
    code: v.string(),
    hostPlayerId: v.id("players"),
    seats: v.array(seatSlot),
    status: v.union(v.literal("lobby"), v.literal("playing"), v.literal("finished")),
    gameId: v.optional(v.id("games")),
  }).index("by_code", ["code"]),

  games: defineTable({
    roomId: v.id("rooms"),
    /** Full engine GameState. Never returned to clients; only `projectView` output is. */
    state: v.any(),
    version: v.number(),
    /** Seats where a bot plays for an absent human. */
    takeover: v.array(v.boolean()),
    /**
     * Melds the player on turn is laying down but hasn't sent yet, shown live to the table.
     * Only valid for the game version it was made at; any committed action clears it.
     */
    draft: v.optional(v.object({ seat: v.number(), version: v.number(), plays: v.array(playValidator) })),
  }),

  gameActions: defineTable({
    gameId: v.id("games"),
    version: v.number(),
    seat: v.number(),
    action: v.any(),
    byBot: v.boolean(),
  }).index("by_game", ["gameId", "version"]),

  presence: defineTable({
    playerId: v.id("players"),
    lastSeenAt: v.number(),
  }).index("by_player", ["playerId"]),
});
