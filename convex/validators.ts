import { v } from "convex/values";

export const playValidator = v.union(
  v.object({ type: v.literal("newMeld"), cardIds: v.array(v.string()) }),
  v.object({ type: v.literal("extendMeld"), meldId: v.string(), cardIds: v.array(v.string()) }),
);

export const actionValidator = v.union(
  v.object({ type: v.literal("drawFromStock") }),
  v.object({ type: v.literal("redrawFirstCard") }),
  v.object({ type: v.literal("takeDiscardPile"), plays: v.array(playValidator) }),
  v.object({
    type: v.literal("commitTurn"),
    plays: v.array(playValidator),
    discard: v.union(v.string(), v.null()),
  }),
  v.object({ type: v.literal("endRound") }),
  v.object({ type: v.literal("startNextRound") }),
);
