import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const seatSlot = v.union(
  v.object({ kind: v.literal("empty") }),
  // `name` is copied in when the player sits, so the game view doesn't read four player documents
  // on every update.
  v.object({ kind: v.literal("human"), playerId: v.id("players"), name: v.optional(v.string()) }),
  v.object({ kind: v.literal("bot") }),
);

export default defineSchema({
  voiceUsage: defineTable({
    cycle: v.string(),
    bytes: v.number(),
    checkedAt: v.number(),
  }),
  voiceSessions: defineTable({
    gameId: v.id("games"),
    roomId: v.id("rooms"),
    playerId: v.id("players"),
    seat: v.number(),
    username: v.optional(v.string()),
    listener: v.optional(v.boolean()),
    ready: v.boolean(),
    expires: v.number(),
  })
    .index("by_game", ["gameId"])
    .index("by_expiry", ["expires"]),
  voiceSignals: defineTable({
    from: v.id("voiceSessions"),
    to: v.id("voiceSessions"),
    sdp: v.string(),
  })
    .index("by_to", ["to"])
    .index("by_from", ["from"]),

  // Anonymous players: the device keeps a secret token, the server maps it to a player.
  players: defineTable({
    token: v.string(),
    name: v.string(),
    /** Games this person sat down to (start, rematch, or taking a bot's seat mid-game). */
    gamesPlayed: v.optional(v.number()),
    /** When they last started or finished a game. */
    lastPlayedAt: v.optional(v.number()),
    /** Games that reached the end (5000 points) with them seated. */
    gamesCompleted: v.optional(v.number()),
    /** Rounds that ended with them seated (a game to 5000 has several). */
    roundsPlayed: v.optional(v.number()),
    /** Completed games their team won, the current run of wins and the longest one. */
    gamesWon: v.optional(v.number()),
    winStreak: v.optional(v.number()),
    bestWinStreak: v.optional(v.number()),
    /** Rounds they ended by going out. */
    goOuts: v.optional(v.number()),
    /** Canastas their team had at the end of each round, summed. */
    cleanCanastas: v.optional(v.number()),
    dirtyCanastas: v.optional(v.number()),
    /** Their team's round scores, summed, and the best one. */
    pointsTotal: v.optional(v.number()),
    bestRound: v.optional(v.number()),
  }).index("by_token", ["token"]),

  rooms: defineTable({
    code: v.string(),
    hostPlayerId: v.id("players"),
    seats: v.array(seatSlot),
    status: v.union(v.literal("lobby"), v.literal("playing"), v.literal("finished")),
    gameId: v.optional(v.id("games")),
    /** Left out of the open tables list (only people with the link or code can sit). */
    private: v.optional(v.boolean()),
    voiceDisabled: v.optional(v.boolean()),
    /** The new-table notice already reached someone: opening the table again doesn't repeat it. */
    announced: v.optional(v.boolean()),
    /** The game is paused because nobody was online: the table doesn't show in the list. */
    idle: v.optional(v.boolean()),
    /** Last heartbeat from someone in this lobby (the open tables list shows recent ones). */
    activeAt: v.optional(v.number()),
  })
    .index("by_code", ["code"])
    .index("by_status", ["status"]),

  /** A device that accepted notifications about new tables (Web Push). */
  pushSubscriptions: defineTable({
    playerId: v.id("players"),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    /** Last notice sent to this device: at most one per NOTICE_EVERY_MS. */
    lastNoticeAt: v.optional(v.number()),
  })
    .index("by_endpoint", ["endpoint"])
    .index("by_player", ["playerId"]),

  /** Someone asked, from the open tables list, to sit at a table. The host approves or refuses. */
  joinRequests: defineTable({
    roomId: v.id("rooms"),
    hostPlayerId: v.id("players"),
    playerId: v.id("players"),
    name: v.string(),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("refused")),
  })
    .index("by_host_status", ["hostPlayerId", "status"])
    .index("by_room", ["roomId"])
    .index("by_player", ["playerId"]),

  games: defineTable({
    roomId: v.id("rooms"),
    /** Full engine GameState. Never returned to clients; only `projectView` output is. */
    state: v.any(),
    version: v.number(),
    /** Seats where a bot plays for an absent human. */
    takeover: v.array(v.boolean()),
    /**
     * Set when a bot's turn comes up and no person at the table is online: bots stop instead of
     * playing an abandoned game forever. The next heartbeat from a seated player resumes it.
     */
    paused: v.optional(v.boolean()),
    /**
     * Cards each seat took from the discard pile this round and still holds (packed card codes,
     * one string per seat): what bots need from the round's history, kept up to date on every
     * save so they don't read the whole event log.
     */
    known: v.optional(v.array(v.string())),
    /** Each bot seat's name for this game (null for people), drawn when the game starts. */
    botNames: v.optional(v.array(v.union(v.string(), v.null()))),
    /** When the game last changed (an action, or creation). The daily cleanup uses it. */
    lastActionAt: v.optional(v.number()),
  }).index("by_last_action", ["lastActionAt"]),

  /** No longer written; kept so the cleanup can delete the rows older games left. */
  gameActions: defineTable({
    gameId: v.id("games"),
    version: v.number(),
    seat: v.number(),
    action: v.any(),
    byBot: v.boolean(),
  }).index("by_game", ["gameId", "version"]),

  /** Every event of a game, one small row each; the game document keeps only the latest ones. */
  gameEvents: defineTable({
    gameId: v.id("games"),
    round: v.number(),
    seq: v.number(),
    event: v.any(),
  }).index("by_game_round", ["gameId", "round", "seq"]),

  /** Melds the player on turn is laying down, shown live to the table. One per game at most. */
  drafts: defineTable({
    gameId: v.id("games"),
    seat: v.number(),
    team: v.union(v.literal("A"), v.literal("B")),
    melds: v.any(),
    newMeldIds: v.array(v.string()),
    /**
     * Set while the player is still choosing how to take the discard pile: only these people
     * (their team) get `melds`. Everyone else gets `publicMelds`, the table with just the meld
     * that uses the pile's top card, or nothing when that meld isn't laid yet.
     */
    fullFor: v.optional(v.array(v.id("players"))),
    publicMelds: v.optional(v.string()),
    publicNewMeldIds: v.optional(v.array(v.string())),
  }).index("by_game", ["gameId"]),

  presence: defineTable({
    playerId: v.id("players"),
    lastSeenAt: v.number(),
  }).index("by_player", ["playerId"]),
});
