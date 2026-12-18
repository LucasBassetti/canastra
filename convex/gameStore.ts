import { decodeState, encodeEvent, encodeState, packCards, unpackCards } from "../engine/codec";
import { type KnownHands, noKnownHands, updateKnown } from "../engine/known";
import type { GameEvent, GameState } from "../engine/types";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";

/**
 * How games are stored, to keep database reads and writes small (the free plan limits them):
 * - the game document holds the state in compact form (engine/codec.ts) with only the last
 *   LOG_TAIL events of the round and the latest round summary, which is all the table needs;
 * - what bots need from the rest of the round (the cards each seat took from the pile and still
 *   holds) is kept up to date on the game document (`known`), so nobody reads the event log;
 * - the events also go to `gameEvents`, one row per save, for replays and analysis only.
 */
export const LOG_TAIL = 8;

export const readState = (game: Pick<Doc<"games">, "state">): GameState => decodeState(game.state);

/** The stored form of a state: compact, with the log trimmed to its tail. */
export function storedState(state: GameState) {
  return encodeState({
    ...state,
    // Only the latest round's summary is ever shown, in the dialog between rounds: keep it while
    // that dialog is up and drop it once play resumes (~340 bytes off every read of the game).
    history: state.status === "playing" ? [] : state.history.slice(-1),
    round: { ...state.round, log: state.round.log.slice(-LOG_TAIL) },
  });
}

/** The known hands stored on the game, or null for games saved before they were kept. */
export function readKnown(game: Pick<Doc<"games">, "known">): KnownHands | null {
  if (!game.known) return null;
  return game.known.map(unpackCards) as KnownHands;
}

/**
 * Writes `next` over the game (the doc the change started from, holding `prev`), plus one row
 * with the events added since `prev`, and keeps the known hands up to date. `extra` lets callers
 * patch other fields in the same write.
 */
export async function saveState(
  ctx: MutationCtx,
  game: Pick<Doc<"games">, "_id" | "known">,
  prev: GameState,
  next: GameState,
  extra: Partial<Pick<Doc<"games">, "takeover" | "paused">> = {},
) {
  const sameRound = prev.round.number === next.round.number;
  const lastSeq = sameRound ? (prev.round.log.at(-1)?.seq ?? 0) : 0;
  const added = next.round.log.filter((event) => event.seq > lastSeq);
  // One row per save instead of one per event: each row carries ~140 bytes of overhead.
  if (added.length > 0) {
    await ctx.db.insert("gameEvents", {
      gameId: game._id,
      round: next.round.number,
      seq: (added[0] as GameEvent).seq,
      event: added.map(encodeEvent),
    });
  }
  const known = updateKnown((sameRound && readKnown(game)) || noKnownHands(), added);
  await ctx.db.patch(game._id, {
    state: storedState(next),
    version: next.version,
    known: known.map(packCards),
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
