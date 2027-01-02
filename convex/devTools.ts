import { ConvexError, v } from "convex/values";
import { createDeck } from "../engine/cards";
import { CROWDED_TABLE } from "../engine/fixtures";
import { arrangeMeld, type Meld } from "../engine/melds";
import { cardsOf } from "../engine/testing";
import { type GameState, type Seat, teamOf } from "../engine/types";
import { internalMutation } from "./_generated/server";
import { deleteRoundEvents, readState, saveState, storedState } from "./gameStore";
import { cycleStart, localVoice } from "./voiceUsage";

// Convex exposes deployment env vars on process.env; its typecheck has no Node types.
declare const process: { env: Record<string, string | undefined> };

/**
 * Development only: rewrites a game into a crowded table (many melds on both sides and a
 * big hand for `seat`) to check the layout. Refuses to run unless ALLOW_DEV_TOOLS=true is
 * set on the deployment, which is only done on the dev deployment.
 * Run: npx convex run devTools:crowdTable '{"gameId":"...","seat":0}'
 */
export const crowdTable = internalMutation({
  args: { gameId: v.id("games"), seat: v.number() },
  handler: async (ctx, { gameId, seat }) => {
    if (process.env.ALLOW_DEV_TOOLS !== "true") throw new ConvexError({ code: "DEV_TOOLS_DISABLED" });
    const game = await ctx.db.get(gameId);
    if (!game) throw new ConvexError({ code: "GAME_NOT_FOUND" });
    const state = readState(game);
    const me = seat as Seat;
    const used = new Set<string>();
    const take = (codes: string) => cardsOf(codes, used);

    const { ourMelds, theirMelds } = CROWDED_TABLE;
    // Two cards fewer than the layout fixture so the stock keeps enough cards to keep playing.
    const myHand = CROWDED_TABLE.myHand.replace("S7 ", "").replace("H6 ", "");

    let nextId = 1;
    const meld = (codes: string): Meld => {
      const arrangement = arrangeMeld(take(codes));
      if (!arrangement) throw new Error(`Invalid fixture meld: ${codes}`);
      return { id: `m${nextId++}`, ...arrangement };
    };
    const myTeam = teamOf(me);
    const otherTeam = myTeam === "A" ? "B" : "A";
    const melds = {
      [myTeam]: ourMelds.map(meld),
      [otherTeam]: theirMelds.map(meld),
    } as GameState["round"]["melds"];
    const hand = take(myHand);

    // Everything not placed yet goes to the pile, the other hands and the stock (the whole deck).
    const rest = createDeck().filter((c) => !used.has(c.id));
    const pile = rest.splice(0, 4);
    const hands = state.round.hands.map((_, s) =>
      s === me ? hand : rest.splice(0, s === (me + 2) % 4 ? 4 : 5),
    ) as GameState["round"]["hands"];

    const round = {
      ...state.round,
      turnSeat: me,
      phase: "draw" as const,
      isFirstTurn: false,
      drawnCardId: null,
      stockExhausted: false,
      stock: rest,
      discardPile: pile,
      hands,
      melds,
      opened: { A: true, B: true },
      nextMeldId: nextId,
      log: [],
    };
    const next: GameState = { ...state, status: "playing", round, version: state.version + 1 };
    await deleteRoundEvents(ctx, gameId, next.round.number);
    await ctx.db.patch(gameId, {
      state: storedState(next),
      version: next.version,
      takeover: [false, false, false, false],
    });
    return { stock: rest.length, pile: pile.length, hand: hand.length };
  },
});

/**
 * Development only: empties the stock of a game, to check what happens when it runs out.
 * Run: npx convex run devTools:emptyStock '{"gameId":"..."}'
 */
export const emptyStock = internalMutation({
  args: { gameId: v.id("games") },
  handler: async (ctx, { gameId }) => {
    if (process.env.ALLOW_DEV_TOOLS !== "true") throw new ConvexError({ code: "DEV_TOOLS_DISABLED" });
    const game = await ctx.db.get(gameId);
    if (!game) throw new ConvexError({ code: "GAME_NOT_FOUND" });
    const state = readState(game);
    const next = {
      ...state,
      version: state.version + 1,
      round: { ...state.round, stock: [], stockExhausted: true },
    };
    await saveState(ctx, game, state, next);
  },
});

// Simulate a quota crossing in the local voice test, then restore the empty counter.
export const simulateVoiceUsage = internalMutation({
  args: { bytes: v.number() },
  handler: async (ctx, { bytes }) => {
    if (!localVoice()) throw new ConvexError({ code: "DEV_TOOLS_DISABLED" });
    const previous = await ctx.db.query("voiceUsage").unique();
    if (previous) await ctx.db.delete(previous._id);
    await ctx.db.insert("voiceUsage", { cycle: cycleStart(Date.now()), checkedAt: Date.now(), bytes });
  },
});
