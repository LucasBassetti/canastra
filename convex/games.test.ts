// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decodeView, unpackMelds } from "../engine/codec";
import { arrangeMeld } from "../engine/melds";
import { cardsOf } from "../engine/testing";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { BOT_NAMES } from "./botNames";
import { LOG_TAIL, readState, storedState } from "./gameStore";
import { scheduleNextStep } from "./games";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const TOKEN = "token-host-0000000001";
const TOKEN_2 = "token-guest-000000002";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function setupRoomWithBots() {
  const t = convexTest(schema, modules);
  await t.mutation(api.players.upsert, { token: TOKEN, name: "Ana" });
  const code = await t.mutation(api.rooms.create, { token: TOKEN });
  await t.mutation(api.rooms.fillWithBots, { token: TOKEN, code });
  const gameId = await t.mutation(api.rooms.start, { token: TOKEN, code });
  return { t, code, gameId };
}

/** The games.view query, with the compact wire view decoded back to the full PlayerView. */
async function viewOf(t: ReturnType<typeof convexTest>, args: { token: string; gameId: Id<"games"> }) {
  const data = await t.query(api.games.view, { ...args, compact: true });
  return { ...data, view: decodeView(data.view) };
}

/** Runs scheduled bot turns until it's the human's turn (or nothing is pending). */
async function runBots(t: ReturnType<typeof convexTest>) {
  for (let i = 0; i < 20; i++) {
    vi.advanceTimersByTime(2_000);
    await t.finishInProgressScheduledFunctions();
  }
}

describe("rooms", () => {
  it("creates a room, seats a guest as the host's partner and fills bots", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(api.players.upsert, { token: TOKEN, name: "Ana" });
    await t.mutation(api.players.upsert, { token: TOKEN_2, name: "Beto" });
    const code = await t.mutation(api.rooms.create, { token: TOKEN });
    await t.mutation(api.rooms.join, { token: TOKEN_2, code });
    await t.mutation(api.rooms.fillWithBots, { token: TOKEN, code });
    const room = (await t.query(api.rooms.get, { token: TOKEN_2, code }))!;
    expect(room.mySeat).toBe(2);
    expect(room.seats.map((s) => s.kind)).toEqual(["human", "bot", "human", "bot"]);
    expect(room.isHost).toBe(false);
  });

  it("only the host can start, and only with every seat filled", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(api.players.upsert, { token: TOKEN, name: "Ana" });
    await t.mutation(api.players.upsert, { token: TOKEN_2, name: "Beto" });
    const code = await t.mutation(api.rooms.create, { token: TOKEN });
    await t.mutation(api.rooms.join, { token: TOKEN_2, code });
    await expect(t.mutation(api.rooms.start, { token: TOKEN, code })).rejects.toThrow(/SEATS_EMPTY/);
    await t.mutation(api.rooms.fillWithBots, { token: TOKEN, code });
    await expect(t.mutation(api.rooms.start, { token: TOKEN_2, code })).rejects.toThrow(/HOST_ONLY/);
  });
});

describe("games", () => {
  it("bots play until it's the human's turn; the view hides other hands", async () => {
    const { t, gameId } = await setupRoomWithBots();
    await runBots(t);
    const { view, seats } = await viewOf(t, { token: TOKEN, gameId });
    expect(view.seat).toBe(0);
    expect(view.turn.seat).toBe(0);
    expect(view.turn.phase).toBe("draw");
    expect(view.hand.length).toBeGreaterThan(0);
    expect(seats.map((s) => s.isBot)).toEqual([false, true, true, true]);
    expect(JSON.stringify(view)).not.toContain('"stock"');
  });

  it("applies human actions and rejects stale versions and rule errors", async () => {
    const { t, gameId } = await setupRoomWithBots();
    await runBots(t);
    const { view } = await viewOf(t, { token: TOKEN, gameId });

    await expect(
      t.mutation(api.games.act, {
        token: TOKEN,
        gameId,
        expectedVersion: view.version - 1,
        action: { type: "drawFromStock" },
      }),
    ).rejects.toThrow(/STALE_VERSION/);

    await t.mutation(api.games.act, {
      token: TOKEN,
      gameId,
      expectedVersion: view.version,
      action: { type: "drawFromStock" },
    });
    const after = (await viewOf(t, { token: TOKEN, gameId })).view;
    expect(after.hand).toHaveLength(view.hand.length + 1);

    await expect(
      t.mutation(api.games.act, {
        token: TOKEN,
        gameId,
        expectedVersion: after.version,
        action: { type: "commitTurn", plays: [], discard: "not-a-card" },
      }),
    ).rejects.toThrow(/CARD_NOT_IN_HAND/);

    await t.mutation(api.games.act, {
      token: TOKEN,
      gameId,
      expectedVersion: after.version,
      action: { type: "commitTurn", plays: [], discard: after.hand[0]!.id },
    });
    const next = (await viewOf(t, { token: TOKEN, gameId })).view;
    expect(next.turn.seat).toBe(1);
  });

  it("a bot takes over the turn of a player who went offline", async () => {
    const { t, gameId } = await setupRoomWithBots();
    await runBots(t);
    // The human never sent a heartbeat → offline. After the absence timeout a bot plays for them.
    vi.advanceTimersByTime(61_000);
    await t.finishInProgressScheduledFunctions();
    await runBots(t);
    const { seats, view } = await viewOf(t, { token: TOKEN, gameId });
    expect(seats[0]?.takenOver).toBe(true);
    expect(view.version).toBeGreaterThan(3);

    // Coming back hands the seat back.
    await t.mutation(api.games.heartbeat, { token: TOKEN, gameId });
    const back = await viewOf(t, { token: TOKEN, gameId });
    expect(back.seats[0]?.takenOver).toBe(false);
  });
});

describe("joining a game in progress", () => {
  it("a person takes a bot's seat and its hand, and the turn waits for them", async () => {
    const { t, code, gameId } = await setupRoomWithBots();
    await t.mutation(api.players.upsert, { token: TOKEN_2, name: "Beto" });
    // Seat 1 (a bot, rival of the host) starts the round: Beto takes it before it plays.
    const joined = await t.mutation(api.rooms.replaceBot, { token: TOKEN_2, code, seat: 1 });
    expect(joined).toBe(gameId);
    await runBots(t);
    const { view, seats } = await viewOf(t, { token: TOKEN_2, gameId });
    expect(view.seat).toBe(1);
    expect(view.hand).toHaveLength(15);
    expect(view.turn.seat).toBe(1);
    expect(view.version).toBe(0);
    expect(seats[1]?.name).toBe("Beto");

    // Only bot seats can be taken.
    await t.mutation(api.players.upsert, { token: "token-third-000000003", name: "Caio" });
    await expect(
      t.mutation(api.rooms.replaceBot, { token: "token-third-000000003", code, seat: 0 }),
    ).rejects.toThrow(/SEAT_TAKEN/);
  });
});

describe("empty stock with an old app version", () => {
  it("a draw from the empty stock ends the round instead of being rejected", async () => {
    const { t, gameId } = await setupRoomWithBots();
    await runBots(t);
    // Our turn, draw phase, stock empty (an old client only knows how to tap the stock).
    await t.run(async (ctx) => {
      const game = (await ctx.db.get(gameId))!;
      const state = game.state as { round: { stock: unknown[]; turnSeat: number; phase: string } };
      expect(state.round.turnSeat).toBe(0);
      await ctx.db.patch(gameId, {
        state: { ...game.state, round: { ...state.round, stock: [], stockExhausted: true } },
      });
    });
    const { view } = await viewOf(t, { token: TOKEN, gameId });
    await t.mutation(api.games.act, {
      token: TOKEN,
      gameId,
      expectedVersion: view.version,
      action: { type: "drawFromStock" },
    });
    const after = await viewOf(t, { token: TOKEN, gameId });
    expect(after.view.status).toBe("roundOver");
  });
});

describe("playing again", () => {
  it("starts a new game at the same table after game over, and the old one points to it", async () => {
    const { t, gameId } = await setupRoomWithBots();
    await expect(t.mutation(api.rooms.rematch, { token: TOKEN, gameId })).rejects.toThrow(/GAME_NOT_OVER/);
    await t.run(async (ctx) => {
      const game = (await ctx.db.get(gameId))!;
      await ctx.db.patch(gameId, { state: { ...game.state, status: "gameOver", winner: "A" } });
    });

    const next = await t.mutation(api.rooms.rematch, { token: TOKEN, gameId });
    expect(next).not.toBe(gameId);
    const old = await viewOf(t, { token: TOKEN, gameId });
    expect(old.currentGameId).toBe(next);
    const fresh = await viewOf(t, { token: TOKEN, gameId: next });
    expect(fresh.view.status).toBe("playing");
    expect(fresh.view.scores).toEqual({ A: 0, B: 0 });
    // Pressing it again (or a second player pressing it) follows instead of starting another.
    expect(await t.mutation(api.rooms.rematch, { token: TOKEN, gameId })).toBe(next);
  });
});

describe("player stats", () => {
  const stats = async (t: ReturnType<typeof convexTest>, name: string) =>
    t.run(async (ctx) => {
      const p = (await ctx.db.query("players").collect()).find((x) => x.name === name)!;
      return { games: p.gamesPlayed ?? 0, last: p.lastPlayedAt ?? null };
    });

  it("counts a game for each person when it starts, on a rematch and when joining mid-game", async () => {
    const { t, code, gameId } = await setupRoomWithBots();
    const started = await stats(t, "Ana");
    expect(started.games).toBe(1);
    expect(started.last).toBeGreaterThan(Date.now() - 1000);

    await t.mutation(api.players.upsert, { token: TOKEN_2, name: "Beto" });
    await t.mutation(api.rooms.replaceBot, { token: TOKEN_2, code, seat: 1 });
    expect((await stats(t, "Beto")).games).toBe(1);
    expect((await stats(t, "Ana")).games).toBe(1);

    await t.run(async (ctx) => {
      const game = (await ctx.db.get(gameId))!;
      await ctx.db.patch(gameId, { state: { ...game.state, status: "gameOver", winner: "A" } });
    });
    vi.advanceTimersByTime(60_000);
    await t.mutation(api.rooms.rematch, { token: TOKEN, gameId });
    const after = await stats(t, "Ana");
    expect(after.games).toBe(2);
    expect(after.last).toBeGreaterThan((started.last as number) + 59_000);
    expect((await stats(t, "Beto")).games).toBe(2);
  });

  it("adds each round's points, canastas and going out, and wins with streaks per game", async () => {
    const { t, gameId } = await setupRoomWithBots(); // Ana sits at seat 0, team A
    const team = (total: number) => ({
      meldPoints: 0,
      canastaBonus: 0,
      goOutBonus: 0,
      handPenalty: 0,
      noCleanCanastaPenalty: 0,
      total,
    });
    const end = (
      status: "roundOver" | "gameOver",
      opts: { points: number; anaWentOut: boolean; winner?: "A" | "B" },
    ) =>
      t.run(async (ctx) => {
        const game = (await ctx.db.get(gameId))!;
        const state = readState(game);
        state.status = status;
        state.winner = opts.winner ?? null;
        state.round.melds.A = [{ id: "m1", ...arrangeMeld(cardsOf("H3 H4 H5 H6 H7 H8 H9"))! }];
        state.history.push({
          round: state.round.number,
          reason: "wentOut",
          wentOutSeat: opts.anaWentOut ? 0 : 1,
          teams: { A: team(opts.points), B: team(-250) },
          scoresAfter: { A: opts.points, B: -250 },
        });
        const stored = storedState(state);
        await ctx.db.patch(gameId, { state: stored });
        await scheduleNextStep(ctx, { ...game, state: stored }, (await ctx.db.get(game.roomId))!);
      });
    const ana = () => t.run(async (ctx) => (await ctx.db.query("players").collect())[0]!);

    await end("roundOver", { points: 700, anaWentOut: true });
    let p = await ana();
    expect([p.roundsPlayed, p.pointsTotal, p.bestRound, p.goOuts, p.cleanCanastas, p.dirtyCanastas]).toEqual([
      1, 700, 700, 1, 1, 0,
    ]);
    expect(p.gamesCompleted).toBeUndefined();

    await end("gameOver", { points: 300, anaWentOut: false, winner: "A" });
    p = await ana();
    expect([p.roundsPlayed, p.pointsTotal, p.bestRound, p.goOuts]).toEqual([2, 1000, 700, 1]);
    expect([p.gamesCompleted, p.gamesWon, p.winStreak, p.bestWinStreak]).toEqual([1, 1, 1, 1]);

    await end("gameOver", { points: -250, anaWentOut: false, winner: "B" });
    p = await ana();
    expect([p.gamesCompleted, p.gamesWon, p.winStreak, p.bestWinStreak]).toEqual([2, 1, 0, 1]);
  });

  it("stamps the last time played when a game ends", async () => {
    const { t, gameId } = await setupRoomWithBots();
    vi.advanceTimersByTime(30 * 60_000);
    await t.run(async (ctx) => {
      const game = (await ctx.db.get(gameId))!;
      const over = { ...game, state: { ...game.state, status: "gameOver", winner: "A" } };
      await ctx.db.patch(gameId, { state: over.state });
      await scheduleNextStep(ctx, over, (await ctx.db.get(game.roomId))!);
    });
    const ended = await stats(t, "Ana");
    expect(ended.games).toBe(1);
    expect(ended.last).toBeGreaterThan(Date.now() - 1000);
  });
});

describe("deleting unused registrations", () => {
  it("deletes a player with no games and keeps one who played or sits at a table", async () => {
    const { t } = await setupRoomWithBots(); // Ana played a game
    await t.mutation(api.players.upsert, { token: TOKEN_2, name: "Beto" });
    const ids = await t.run(async (ctx) => (await ctx.db.query("players").collect()).map((p) => p._id));
    const result = await t.mutation(internal.admin.deletePlayers, { ids });
    expect(result).toEqual({ deleted: ["Beto"], kept: ["Ana"] });
    expect(await t.run(async (ctx) => (await ctx.db.query("players").collect()).map((p) => p.name))).toEqual([
      "Ana",
    ]);
  });
});

describe("bot names", () => {
  it("names each bot from the list for this game, never with a seated person's name", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(api.players.upsert, { token: TOKEN, name: "Nete" });
    const code = await t.mutation(api.rooms.create, { token: TOKEN });
    await t.mutation(api.rooms.fillWithBots, { token: TOKEN, code });
    const gameId = await t.mutation(api.rooms.start, { token: TOKEN, code });
    const { seats } = await viewOf(t, { token: TOKEN, gameId });
    const bots = seats.filter((s) => s.isBot).map((s) => s.name);
    expect(bots).toHaveLength(3);
    expect(new Set(bots).size).toBe(3);
    for (const name of bots) expect(BOT_NAMES.filter((n) => n !== "Nete")).toContain(name);
  });

  it("renames the bot that shares the name of someone who takes a seat mid-game", async () => {
    const { t, code, gameId } = await setupRoomWithBots();
    const before = (await viewOf(t, { token: TOKEN, gameId })).seats;
    const twin = before.findIndex((s, i) => s.isBot && i !== 1);
    await t.mutation(api.players.upsert, { token: TOKEN_2, name: before[twin]!.name! });
    await t.mutation(api.rooms.replaceBot, { token: TOKEN_2, code, seat: 1 });
    const after = (await viewOf(t, { token: TOKEN, gameId })).seats;
    expect(after[1]).toMatchObject({ isBot: false, name: before[twin]!.name });
    expect(after[twin]!.name).not.toBe(before[twin]!.name);
    const names = after.map((s) => s.name);
    expect(new Set(names).size).toBe(4);
  });
});

describe("open tables", () => {
  const TOKEN_3 = "token-third-000000003";
  async function hostWithTable() {
    const t = convexTest(schema, modules);
    await t.mutation(api.players.upsert, { token: TOKEN, name: "Ana" });
    await t.mutation(api.players.upsert, { token: TOKEN_2, name: "Beto" });
    await t.mutation(api.players.upsert, { token: TOKEN_3, name: "Caio" });
    const code = await t.mutation(api.rooms.create, { token: TOKEN });
    // The host is in the lobby: its heartbeat marks the table active.
    await t.mutation(api.players.heartbeat, { token: TOKEN, code });
    return { t, code };
  }

  it("lists a lobby only while someone is in it", async () => {
    const { t, code } = await hostWithTable();
    expect(await t.query(api.rooms.listOpen, { token: TOKEN_2 })).toHaveLength(1);
    vi.advanceTimersByTime(2 * 60_000); // the host closed the app
    expect(await t.query(api.rooms.listOpen, { token: TOKEN_2 })).toHaveLength(0);
    // Online somewhere else (no code) doesn't bring the table back; being in the lobby does.
    await t.mutation(api.players.heartbeat, { token: TOKEN });
    expect(await t.query(api.rooms.listOpen, { token: TOKEN_2 })).toHaveLength(0);
    await t.mutation(api.players.heartbeat, { token: TOKEN, code });
    expect(await t.query(api.rooms.listOpen, { token: TOKEN_2 })).toHaveLength(1);
  });

  it("drops a game nobody played for a while, even with its host playing another one", async () => {
    const { t, gameId } = await setupRoomWithBots();
    await t.mutation(api.players.upsert, { token: TOKEN_2, name: "Beto" });
    expect(await t.query(api.rooms.listOpen, { token: TOKEN_2 })).toHaveLength(1);
    // The host left this game; it stopped moving (or got paused).
    await t.run((ctx) => ctx.db.patch(gameId, { lastActionAt: Date.now() - 30 * 60_000 }));
    // ...and opened a new table, so they're online.
    const code2 = await t.mutation(api.rooms.create, { token: TOKEN });
    await t.mutation(api.players.heartbeat, { token: TOKEN, code: code2 });
    const list = await t.query(api.rooms.listOpen, { token: TOKEN_2 });
    expect(list).toHaveLength(1);
    expect(list[0]?.playing).toBe(false);
    await t.run((ctx) => ctx.db.patch(gameId, { lastActionAt: Date.now(), paused: true }));
    expect((await t.query(api.rooms.listOpen, { token: TOKEN_2 })).filter((r) => r.playing)).toHaveLength(0);
  });

  it("lists public tables with the host, people and a free seat, without the code", async () => {
    const { t, code } = await hostWithTable();
    const list = await t.query(api.rooms.listOpen, { token: TOKEN_2 });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ hostName: "Ana", people: 1, playing: false, hasSeat: true, code: null });
    // The host sees their own table with its code.
    expect((await t.query(api.rooms.listOpen, { token: TOKEN }))[0]?.code).toBe(code);
    await t.mutation(api.rooms.setPrivate, { token: TOKEN, code, private: true });
    expect(await t.query(api.rooms.listOpen, { token: TOKEN_2 })).toHaveLength(0);
    await expect(t.mutation(api.rooms.setPrivate, { token: TOKEN_2, code, private: false })).rejects.toThrow(
      /HOST_ONLY/,
    );
  });

  it("tells the people on each side: blue is the host's team, or the viewer's at their own table", async () => {
    const { t, code } = await hostWithTable();
    await t.mutation(api.rooms.join, { token: TOKEN_2, code, seat: 1 });
    await t.mutation(api.rooms.setBot, { token: TOKEN, code, seat: 2, bot: true });
    const teamsFor = async (token: string) => (await t.query(api.rooms.listOpen, { token }))[0]?.teams;
    expect(await teamsFor(TOKEN_3)).toEqual({ blue: ["Ana"], red: ["Beto"] });
    expect(await teamsFor(TOKEN_2)).toEqual({ blue: ["Beto"], red: ["Ana"] });
    await t.mutation(api.rooms.join, { token: TOKEN_3, code, seat: 2 });
    expect(await teamsFor(TOKEN)).toEqual({ blue: ["Ana", "Caio"], red: ["Beto"] });
  });

  it("asks, the host approves, and the asker gets the code to pick a seat", async () => {
    const { t, code } = await hostWithTable();
    const [table] = await t.query(api.rooms.listOpen, { token: TOKEN_2 });
    const requestId = await t.mutation(api.rooms.requestJoin, { token: TOKEN_2, roomId: table!.roomId });
    // Asking twice keeps one request.
    expect(await t.mutation(api.rooms.requestJoin, { token: TOKEN_2, roomId: table!.roomId })).toBe(
      requestId,
    );
    expect(await t.query(api.rooms.myRequest, { token: TOKEN_2, requestId })).toEqual({
      status: "pending",
      code: null,
    });
    expect((await t.query(api.rooms.listOpen, { token: TOKEN_2 }))[0]?.requested).toBe(true);

    const pending = await t.query(api.rooms.pendingRequests, { token: TOKEN });
    expect(pending).toEqual([{ requestId, name: "Beto" }]);
    // Only the host can answer.
    await t.mutation(api.rooms.answerRequest, { token: TOKEN_3, requestId, approve: true });
    expect((await t.query(api.rooms.myRequest, { token: TOKEN_2, requestId }))?.status).toBe("pending");

    await t.mutation(api.rooms.answerRequest, { token: TOKEN, requestId, approve: true });
    expect(await t.query(api.rooms.myRequest, { token: TOKEN_2, requestId })).toEqual({
      status: "approved",
      code,
    });
    expect(await t.query(api.rooms.pendingRequests, { token: TOKEN })).toEqual([]);
  });

  it("a refused request says so, and a full table can't be asked for", async () => {
    const { t, code } = await hostWithTable();
    const [table] = await t.query(api.rooms.listOpen, { token: TOKEN_2 });
    const requestId = await t.mutation(api.rooms.requestJoin, { token: TOKEN_2, roomId: table!.roomId });
    await t.mutation(api.rooms.answerRequest, { token: TOKEN, requestId, approve: false });
    expect((await t.query(api.rooms.myRequest, { token: TOKEN_2, requestId }))?.status).toBe("refused");

    for (const [token, seat] of [
      [TOKEN_2, 1],
      [TOKEN_3, 2],
    ] as const)
      await t.mutation(api.rooms.join, { token, code, seat });
    await t.mutation(api.players.upsert, { token: "token-fourth-00000004", name: "Duda" });
    await t.mutation(api.rooms.join, { token: "token-fourth-00000004", code, seat: 3 });
    expect((await t.query(api.rooms.listOpen, { token: TOKEN })).at(0)?.hasSeat).toBe(false);
    await t.mutation(api.players.upsert, { token: "token-fifth-000000005", name: "Eva" });
    await expect(
      t.mutation(api.rooms.requestJoin, { token: "token-fifth-000000005", roomId: table!.roomId }),
    ).rejects.toThrow(/ROOM_FULL/);
  });

  it("a game in progress with bots stays listed with a free seat", async () => {
    const { t } = await setupRoomWithBots();
    await t.mutation(api.players.upsert, { token: TOKEN_2, name: "Beto" });
    const [table] = await t.query(api.rooms.listOpen, { token: TOKEN_2 });
    expect(table).toMatchObject({ playing: true, people: 1, hasSeat: true });
  });
});

describe("new table notices", () => {
  const TOKEN_3 = "token-third-000000003";
  const sub = (token: string, n: number) => ({
    token,
    endpoint: `https://push.example/${n}`,
    p256dh: "k",
    auth: "a",
  });

  it("tells subscribed people except the host, and at most once every 30 minutes", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(api.players.upsert, { token: TOKEN, name: "Nete" });
    await t.mutation(api.players.upsert, { token: TOKEN_2, name: "Beto" });
    await t.mutation(api.push.subscribe, sub(TOKEN, 1));
    await t.mutation(api.push.subscribe, sub(TOKEN_2, 2));
    // Subscribing again doesn't add a second row.
    await t.mutation(api.push.subscribe, sub(TOKEN_2, 2));

    const code = await t.mutation(api.rooms.create, { token: TOKEN });
    const room = (await t.run((ctx) => ctx.db.query("rooms").collect()))[0]!;
    const notice = await t.mutation(internal.push.prepareTableNotice, { roomId: room._id });
    expect(notice).toMatchObject({
      title: "Nete acabou de criar uma mesa",
      body: "Toque pra entrar",
      url: `/sala/${code}`,
    });
    expect(notice?.targets.map((x) => x.endpoint)).toEqual(["https://push.example/2"]);

    // A second table right away: Beto was just told, so nobody is left.
    await t.mutation(api.rooms.create, { token: TOKEN });
    const rooms = await t.run((ctx) => ctx.db.query("rooms").collect());
    expect(await t.mutation(internal.push.prepareTableNotice, { roomId: rooms[1]!._id })).toBeNull();
    vi.advanceTimersByTime(31 * 60_000);
    expect(await t.mutation(internal.push.prepareTableNotice, { roomId: rooms[1]!._id })).not.toBeNull();
  });

  it("says nothing about a private table or to people playing a game", async () => {
    const { t, code } = await (async () => {
      const t = convexTest(schema, modules);
      await t.mutation(api.players.upsert, { token: TOKEN, name: "Nete" });
      await t.mutation(api.players.upsert, { token: TOKEN_2, name: "Beto" });
      await t.mutation(api.players.upsert, { token: TOKEN_3, name: "Caio" });
      await t.mutation(api.push.subscribe, sub(TOKEN_2, 2));
      await t.mutation(api.push.subscribe, sub(TOKEN_3, 3));
      // Caio is in the middle of a game.
      const other = await t.mutation(api.rooms.create, { token: TOKEN_3 });
      await t.mutation(api.rooms.fillWithBots, { token: TOKEN_3, code: other });
      await t.mutation(api.rooms.start, { token: TOKEN_3, code: other });
      const code = await t.mutation(api.rooms.create, { token: TOKEN });
      return { t, code };
    })();
    const room = (await t.query(api.rooms.get, { token: TOKEN, code }))!;
    const roomId = (await t.run((ctx) => ctx.db.query("rooms").collect())).find(
      (r) => r.code === room.code,
    )!._id;
    await t.mutation(api.rooms.setPrivate, { token: TOKEN, code, private: true });
    expect(await t.mutation(internal.push.prepareTableNotice, { roomId })).toBeNull();
    await t.mutation(api.rooms.setPrivate, { token: TOKEN, code, private: false });
    const notice = await t.mutation(internal.push.prepareTableNotice, { roomId });
    expect(notice?.targets.map((x) => x.endpoint)).toEqual(["https://push.example/2"]);
  });
});

describe("when a table is announced", () => {
  /** Notices queued so far, with how long after now each one goes out. */
  const queued = (t: ReturnType<typeof convexTest>) =>
    t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect())
        .filter((job) => job.name.includes("sendTableNotice"))
        .map((job) => job.scheduledTime - Date.now()),
    );
  const setup = async () => {
    const t = convexTest(schema, modules);
    await t.mutation(api.players.upsert, { token: TOKEN, name: "Nete" });
    await t.mutation(api.players.upsert, { token: TOKEN_2, name: "Beto" });
    await t.mutation(api.push.subscribe, {
      token: TOKEN_2,
      endpoint: "https://push.example/2",
      p256dh: "k",
      auth: "a",
    });
    return t;
  };

  it("goes out right away for an open table, later when the app didn't ask", async () => {
    const t = await setup();
    await t.mutation(api.rooms.create, { token: TOKEN, private: false });
    expect(await queued(t)).toEqual([0]);
    await t.mutation(api.rooms.create, { token: TOKEN });
    expect(await queued(t)).toEqual([0, 20_000]);
  });

  it("waits for a closed table to be opened, and happens once per table", async () => {
    const t = await setup();
    const code = await t.mutation(api.rooms.create, { token: TOKEN, private: true });
    const roomId = (await t.run((ctx) => ctx.db.query("rooms").first()))!._id;
    const view = async () => (await t.query(api.rooms.get, { token: TOKEN, code }))!;
    expect(await queued(t)).toEqual([]);
    expect(await view()).toMatchObject({ isPrivate: true, announced: false });

    await t.mutation(api.rooms.setPrivate, { token: TOKEN, code, private: false });
    expect(await queued(t)).toEqual([0]);
    expect(await t.mutation(internal.push.prepareTableNotice, { roomId })).not.toBeNull();
    expect(await view()).toMatchObject({ isPrivate: false, announced: true });

    // Closing and opening again says nothing, even once the device could be told again.
    vi.advanceTimersByTime(31 * 60_000);
    await t.mutation(api.rooms.setPrivate, { token: TOKEN, code, private: true });
    await t.mutation(api.rooms.setPrivate, { token: TOKEN, code, private: false });
    expect(await queued(t)).toHaveLength(1);
    expect(await t.mutation(internal.push.prepareTableNotice, { roomId })).toBeNull();
  });

  it("doesn't happen when the table is opened with the game already going", async () => {
    const t = await setup();
    const code = await t.mutation(api.rooms.create, { token: TOKEN, private: true });
    await t.mutation(api.rooms.fillWithBots, { token: TOKEN, code });
    await t.mutation(api.rooms.start, { token: TOKEN, code });
    await t.mutation(api.rooms.setPrivate, { token: TOKEN, code, private: false });
    expect(await queued(t)).toEqual([]);
  });
});

describe("storage", () => {
  it("keeps the game document compact, the known hands on it and the events in one row per save", async () => {
    const { t, gameId } = await setupRoomWithBots();
    await runBots(t);
    const { doc, rows } = await t.run(async (ctx) => ({
      doc: (await ctx.db.get(gameId))!,
      rows: await ctx.db
        .query("gameEvents")
        .withIndex("by_game_round", (q) => q.eq("gameId", gameId).eq("round", 1))
        .collect(),
    }));
    const stored = doc.state as { codec?: number; round: { hands: string[]; log: string[] } };
    expect(stored.codec).toBe(3);
    // Each hand is one string of 2-character card codes.
    expect(typeof stored.round.hands[0]).toBe("string");
    expect(stored.round.log.length).toBeLessThanOrEqual(LOG_TAIL);
    // No round summary while a round is being played (it's only shown between rounds).
    expect((doc.state as { history: unknown[] }).history).toEqual([]);
    // Bots read what each seat took from the pile here, not from the event rows.
    expect(doc.known).toHaveLength(4);
    // A bot's whole turn (draw, melds, discard) is one row; the sequence has no gaps.
    const events = rows.flatMap((r) => (Array.isArray(r.event) ? r.event : [r.event]) as string[]);
    expect(rows.length).toBeLessThan(events.length);
    expect(events.map((e) => Number(e.split(".")[0]))).toEqual(events.map((_, i) => i + 1));
    // The table still sees full cards and the latest events.
    const { view } = await viewOf(t, { token: TOKEN, gameId });
    expect(view.hand[0]?.rank).toBeDefined();
    expect(view.log.at(-1)?.seq).toBe(events.length);
  });
});

describe("abandoned tables", () => {
  it("bots stop when no person is online and resume when someone comes back", async () => {
    const { t, gameId } = await setupRoomWithBots();
    await runBots(t);
    // Nobody online for a while: the absence check hands the seat to a bot, which finds an
    // empty table and pauses instead of playing on forever.
    vi.advanceTimersByTime(61_000);
    await t.finishInProgressScheduledFunctions();
    await runBots(t);
    const paused = await viewOf(t, { token: TOKEN, gameId });
    await runBots(t);
    await runBots(t);
    const still = await viewOf(t, { token: TOKEN, gameId });
    expect(still.view.version).toBe(paused.view.version);

    // The player comes back: the seat is theirs again and the turn is waiting for them.
    await t.mutation(api.games.heartbeat, { token: TOKEN, gameId });
    const back = await viewOf(t, { token: TOKEN, gameId });
    expect(back.seats[0]?.takenOver).toBe(false);
    expect(back.view.turn.seat).toBe(0);
  });
});

describe("choosing a side", () => {
  async function hostWithBots() {
    const t = convexTest(schema, modules);
    await t.mutation(api.players.upsert, { token: TOKEN, name: "Ana" });
    await t.mutation(api.players.upsert, { token: TOKEN_2, name: "Beto" });
    const code = await t.mutation(api.rooms.create, { token: TOKEN });
    await t.mutation(api.rooms.fillWithBots, { token: TOKEN, code });
    return { t, code };
  }

  it("lets a newcomer sit as the host's rival, replacing a bot", async () => {
    const { t, code } = await hostWithBots();
    await t.mutation(api.rooms.join, { token: TOKEN_2, code, seat: 1 });
    const room = (await t.query(api.rooms.get, { token: TOKEN_2, code }))!;
    expect(room.mySeat).toBe(1);
    expect(room.hostName).toBe("Ana");
    expect(room.seats.map((s) => s.kind)).toEqual(["human", "human", "bot", "bot"]);
  });

  it("lets a newcomer be the host's partner", async () => {
    const { t, code } = await hostWithBots();
    await t.mutation(api.rooms.join, { token: TOKEN_2, code, seat: 2 });
    expect((await t.query(api.rooms.get, { token: TOKEN_2, code }))?.mySeat).toBe(2);
  });

  it("refuses a seat taken by another person", async () => {
    const { t, code } = await hostWithBots();
    await expect(t.mutation(api.rooms.join, { token: TOKEN_2, code, seat: 0 })).rejects.toThrow(/SEAT_TAKEN/);
  });

  it("switching into a bot's seat swaps the bot into the old one", async () => {
    const { t, code } = await hostWithBots();
    await t.mutation(api.rooms.join, { token: TOKEN_2, code, seat: 2 });
    await t.mutation(api.rooms.takeSeat, { token: TOKEN_2, code, seat: 3 });
    const room = (await t.query(api.rooms.get, { token: TOKEN_2, code }))!;
    expect(room.mySeat).toBe(3);
    expect(room.seats.map((s) => s.kind)).toEqual(["human", "bot", "bot", "human"]);
  });
});

describe("arranging seats in the lobby", () => {
  const TOKEN_3 = "token-third-000000003";
  async function hostAndGuest() {
    const t = convexTest(schema, modules);
    await t.mutation(api.players.upsert, { token: TOKEN, name: "Ana" });
    await t.mutation(api.players.upsert, { token: TOKEN_2, name: "Beto" });
    await t.mutation(api.players.upsert, { token: TOKEN_3, name: "Caio" });
    const code = await t.mutation(api.rooms.create, { token: TOKEN });
    await t.mutation(api.rooms.join, { token: TOKEN_2, code, seat: 2 });
    return { t, code };
  }
  const names = async (t: ReturnType<typeof convexTest>, code: string) =>
    (await t.query(api.rooms.get, { token: TOKEN, code }))!.seats.map((s) => s.name ?? s.kind);

  it("the host swaps two people", async () => {
    const { t, code } = await hostAndGuest();
    await t.mutation(api.rooms.moveSeat, { token: TOKEN, code, from: 2, to: 1 });
    expect(await names(t, code)).toEqual(["Ana", "Beto", "empty", "empty"]);
    // The host moves too, swapping with a person.
    await t.mutation(api.rooms.moveSeat, { token: TOKEN, code, from: 0, to: 1 });
    expect(await names(t, code)).toEqual(["Beto", "Ana", "empty", "empty"]);
    expect((await t.query(api.rooms.get, { token: TOKEN, code }))?.isHost).toBe(true);
  });

  it("a guest moves only themselves, and only to a seat without a person", async () => {
    const { t, code } = await hostAndGuest();
    await t.mutation(api.rooms.join, { token: TOKEN_3, code, seat: 1 });
    await t.mutation(api.rooms.moveSeat, { token: TOKEN_2, code, from: 2, to: 3 });
    expect(await names(t, code)).toEqual(["Ana", "Caio", "empty", "Beto"]);
    await expect(t.mutation(api.rooms.moveSeat, { token: TOKEN_2, code, from: 3, to: 0 })).rejects.toThrow(
      /SEAT_TAKEN/,
    );
    await expect(t.mutation(api.rooms.moveSeat, { token: TOKEN_2, code, from: 1, to: 2 })).rejects.toThrow(
      /HOST_ONLY/,
    );
  });

  it("the host removes a person, who can come back", async () => {
    const { t, code } = await hostAndGuest();
    await expect(t.mutation(api.rooms.removePlayer, { token: TOKEN_2, code, seat: 0 })).rejects.toThrow(
      /HOST_ONLY/,
    );
    await t.mutation(api.rooms.removePlayer, { token: TOKEN, code, seat: 2 });
    expect(await names(t, code)).toEqual(["Ana", "empty", "empty", "empty"]);
    expect((await t.query(api.rooms.get, { token: TOKEN_2, code }))?.mySeat).toBe(-1);
    // The host's own seat isn't removable (leaving is how the host goes).
    await t.mutation(api.rooms.removePlayer, { token: TOKEN, code, seat: 0 });
    expect(await names(t, code)).toEqual(["Ana", "empty", "empty", "empty"]);
    await t.mutation(api.rooms.join, { token: TOKEN_2, code });
    expect((await t.query(api.rooms.get, { token: TOKEN_2, code }))?.mySeat).toBe(2);
  });
});

describe("live drafts", () => {
  async function humanToPlay() {
    const { t, gameId } = await setupRoomWithBots();
    await runBots(t);
    const { setupGame } = await import("../engine/testing");
    const state = setupGame({
      hands: { 0: "H3 H4 H5 C9 D2" },
      turnSeat: 0,
      phase: "play",
      opened: { A: true },
    });
    const game = (await t.run((ctx) => ctx.db.get(gameId)))!;
    state.version = game.version;
    await t.run((ctx) => ctx.db.patch(gameId, { state }));
    return { t, gameId, version: game.version };
  }

  it("shows the melds being laid down to the table", async () => {
    const { t, gameId, version } = await humanToPlay();
    await t.mutation(api.games.setDraft, {
      token: TOKEN,
      gameId,
      version,
      plays: [{ type: "newMeld", cardIds: ["H3a", "H4a", "H5a"] }],
    });
    const draft = await t.query(api.games.draft, { token: TOKEN, gameId });
    expect(draft?.seat).toBe(0);
    expect(draft?.newMeldIds).toHaveLength(1);
    const melds = draft?.melds as Array<{ slots: Array<{ card: { id: string } }> }>;
    expect(melds.at(-1)?.slots.map((s) => s.card.id)).toEqual(["H3a", "H4a", "H5a"]);
    // Current app versions get the melds packed and unpack them on the device.
    const compact = await t.query(api.games.draft, { token: TOKEN, gameId, compact: true });
    const packed = compact?.melds as string;
    expect(typeof packed).toBe("string");
    expect(unpackMelds(packed)).toEqual(melds);
    expect(packed.length).toBeLessThan(JSON.stringify(melds).length / 5);
  });

  it("while taking the pile, the other team sees only the meld with the pile's card", async () => {
    const TOKEN_3 = "token-third-000000003";
    const TOKEN_4 = "token-outside-0000004";
    const t = convexTest(schema, modules);
    for (const [token, name] of [
      [TOKEN, "Ana"],
      [TOKEN_2, "Beto"],
      [TOKEN_3, "Caio"],
      [TOKEN_4, "Duda"],
    ] as const)
      await t.mutation(api.players.upsert, { token, name });
    const code = await t.mutation(api.rooms.create, { token: TOKEN });
    await t.mutation(api.rooms.join, { token: TOKEN_2, code, seat: 1 });
    await t.mutation(api.rooms.join, { token: TOKEN_3, code, seat: 2 });
    await t.mutation(api.rooms.fillWithBots, { token: TOKEN, code });
    const gameId = await t.mutation(api.rooms.start, { token: TOKEN, code });
    const { setupGame } = await import("../engine/testing");
    const state = setupGame({
      hands: { 0: "H3 H4 CJ CQ CK S9 D8" },
      pile: "D4 S6 H5",
      stock: "C2 C3 C4",
      turnSeat: 0,
      phase: "draw",
      opened: { A: true },
    });
    const version = (await t.run((ctx) => ctx.db.get(gameId)))!.version;
    state.version = version;
    await t.run((ctx) => ctx.db.patch(gameId, { state }));

    const lay = (plays: Array<{ type: "newMeld"; cardIds: string[] }>) =>
      t.mutation(api.games.setDraft, { token: TOKEN, gameId, version, plays });
    const seenBy = async (token: string) => {
      const draft = await t.query(api.games.draft, { token, gameId, compact: true });
      if (!draft) return null;
      const melds = unpackMelds(draft.melds as string).map((m) => m.slots.map((s) => s.card.id));
      expect(draft.newMeldIds).toHaveLength(melds.length);
      return melds;
    };
    const withPile = { type: "newMeld" as const, cardIds: ["H3a", "H4a", "H5a"] };
    const fromHand = { type: "newMeld" as const, cardIds: ["CJa", "CQa", "CKa"] };

    await lay([fromHand, withPile]);
    expect(await seenBy(TOKEN_2)).toEqual([withPile.cardIds]);
    expect(await seenBy(TOKEN_3)).toEqual([fromHand.cardIds, withPile.cardIds]);
    // Someone who isn't at the table gets no more than the other team.
    expect(await seenBy(TOKEN_4)).toEqual([withPile.cardIds]);
    // Without the pile's card laid, the other team sees nothing yet.
    await lay([fromHand]);
    expect(await seenBy(TOKEN_2)).toBeNull();
    expect(await seenBy(TOKEN_3)).toEqual([fromHand.cardIds]);

    // Once the pile is taken, everything is on the table for everyone.
    await t.mutation(api.games.act, {
      token: TOKEN,
      gameId,
      expectedVersion: version,
      action: { type: "takeDiscardPile", plays: [withPile, fromHand] },
    });
    const { view } = await viewOf(t, { token: TOKEN_2, gameId });
    expect(view.melds.A).toHaveLength(2);
  });

  it("ignores an invalid layout and clears when emptied", async () => {
    const { t, gameId, version } = await humanToPlay();
    await t.mutation(api.games.setDraft, {
      token: TOKEN,
      gameId,
      version,
      plays: [{ type: "newMeld", cardIds: ["H3a", "C9a", "D2a"] }],
    });
    expect(await t.query(api.games.draft, { token: TOKEN, gameId })).toBeNull();
    await t.mutation(api.games.setDraft, {
      token: TOKEN,
      gameId,
      version,
      plays: [{ type: "newMeld", cardIds: ["H3a", "H4a", "H5a"] }],
    });
    await t.mutation(api.games.setDraft, { token: TOKEN, gameId, version, plays: [] });
    expect(await t.query(api.games.draft, { token: TOKEN, gameId })).toBeNull();
  });

  it("disappears once the turn is sent", async () => {
    const { t, gameId, version } = await humanToPlay();
    await t.mutation(api.games.setDraft, {
      token: TOKEN,
      gameId,
      version,
      plays: [{ type: "newMeld", cardIds: ["H3a", "H4a", "H5a"] }],
    });
    await t.mutation(api.games.act, {
      token: TOKEN,
      gameId,
      expectedVersion: version,
      action: {
        type: "commitTurn",
        plays: [{ type: "newMeld", cardIds: ["H3a", "H4a", "H5a"] }],
        discard: "C9a",
      },
    });
    expect(await t.query(api.games.draft, { token: TOKEN, gameId })).toBeNull();
  });
});

describe("view compatibility", () => {
  it("sends the full view to app versions that don't ask for the compact one", async () => {
    const { t, gameId } = await setupRoomWithBots();
    await runBots(t);
    const full = await t.query(api.games.view, { token: TOKEN, gameId });
    expect(Array.isArray(full.view.hand)).toBe(true);
    const compact = await t.query(api.games.view, { token: TOKEN, gameId, compact: true });
    expect(typeof compact.view.hand).toBe("string");
  });
});

describe("daily cleanup", () => {
  it("deletes games idle for 2 days with their events and room, and keeps recent ones", async () => {
    const { t, code, gameId } = await setupRoomWithBots();
    await runBots(t);
    const now = Date.now();
    // The first game hasn't had an action for 3 days.
    await t.run((ctx) => ctx.db.patch(gameId, { lastActionAt: now - 3 * 24 * 60 * 60 * 1000 }));

    const result = await t.mutation(internal.cleanup.deleteOldGames, { now });
    expect(result.games).toBe(1);
    const left = await t.run(async (ctx) => ({
      game: await ctx.db.get(gameId),
      events: await ctx.db
        .query("gameEvents")
        .withIndex("by_game_round", (q) => q.eq("gameId", gameId))
        .collect(),
      room: await ctx.db
        .query("rooms")
        .withIndex("by_code", (q) => q.eq("code", code))
        .unique(),
    }));
    expect(left.game).toBeNull();
    expect(left.events).toHaveLength(0);
    expect(left.room).toBeNull();
  });

  it("keeps a game that had an action recently", async () => {
    const { t, gameId } = await setupRoomWithBots();
    await runBots(t);
    const result = await t.mutation(internal.cleanup.deleteOldGames, {});
    expect(result.games).toBe(0);
    expect(await t.run((ctx) => ctx.db.get(gameId))).not.toBeNull();
  });
});

describe("deleting test data", () => {
  it("removes test players and their rooms, but keeps anyone online", async () => {
    const { t, code, gameId } = await setupRoomWithBots(); // host "Ana", online right now
    const kept = await t.mutation(internal.admin.deleteTestData, { names: ["Ana"] });
    expect(kept.players).toBe(0);
    expect(await t.run((ctx) => ctx.db.get(gameId))).not.toBeNull();

    vi.advanceTimersByTime(5 * 60_000); // gone for a while
    const result = await t.mutation(internal.admin.deleteTestData, { names: ["Ana"] });
    expect(result).toMatchObject({ players: 1, rooms: 1, games: 1 });
    const left = await t.run(async (ctx) => ({
      players: await ctx.db.query("players").collect(),
      room: await ctx.db
        .query("rooms")
        .withIndex("by_code", (q) => q.eq("code", code))
        .unique(),
      game: await ctx.db.get(gameId),
    }));
    expect(left.players).toHaveLength(0);
    expect(left.room).toBeNull();
    expect(left.game).toBeNull();
  });
});
