import { decodeEvent, decodeState, encodeEvent, encodeState } from "../engine/codec";
import type { GameState } from "../engine/types";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";

/**
 * How games are stored, to keep database reads and writes small (the free plan limits them):
 * - the game document holds the state in compact form (engine/codec.ts) with only the last
 *   LOG_TAIL events of the round and the latest round summary, which is all the table needs;
 * - every event also goes to `gameEvents`, one small row each, read only by bots (who track
 *   what each player picked up and discarded this round).
 */
export const LOG_TAIL = 8;

export const readState = (game: Pick<Doc<"games">, "state">): GameState => decodeState(game.state);

/** The stored form of a state: compact, with the log trimmed to its tail. */
export function storedState(state: GameState) {
  return encodeState({
    ...state,
    // Only the latest round's summary is ever shown (the dialog after a round); older ones grew
    // the document by ~300 bytes a round for nothing.
    history: state.history.slice(-1),
    round: { ...state.round, log: state.round.log.slice(-LOG_TAIL) },
  });
}

/** The state with this round's whole log, for bots. */
export async function withFullLog(ctx: QueryCtx, gameId: Id<"games">, state: GameState): Promise<GameState> {
  const rows = await ctx.db
    .query("gameEvents")
    .withIndex("by_game_round", (q) => q.eq("gameId", gameId).eq("round", state.round.number))
    .collect();
  if (rows.length === 0) return state;
  return { ...state, round: { ...state.round, log: rows.map((r) => decodeEvent(r.event)) } };
}

/**
 * Writes `next` over the game, plus a row for every event added since `prev` (the state the
 * change started from). `extra` lets callers patch other fields in the same write.
 */
export async function saveState(
  ctx: MutationCtx,
  gameId: Id<"games">,
  prev: GameState,
  next: GameState,
  extra: Partial<Pick<Doc<"games">, "takeover" | "paused">> = {},
) {
  const sameRound = prev.round.number === next.round.number;
  const lastSeq = sameRound ? (prev.round.log.at(-1)?.seq ?? 0) : 0;
  for (const event of next.round.log) {
    if (event.seq <= lastSeq) continue;
    await ctx.db.insert("gameEvents", {
      gameId,
      round: next.round.number,
      seq: event.seq,
      event: encodeEvent(event),
    });
  }
  await ctx.db.patch(gameId, {
    state: storedState(next),
    version: next.version,
    lastActionAt: Date.now(),
    ...extra,
  });
}

/** Drops the stored events of a round (dev tools that rewrite a round from scratch). */
export async function deleteRoundEvents(ctx: MutationCtx, gameId: Id<"games">, round: number) {
  const rows = await ctx.db
    .query("gameEvents")
    .withIndex("by_game_round", (q) => q.eq("gameId", gameId).eq("round", round))
    .collect();
  for (const row of rows) await ctx.db.delete(row._id);
}
