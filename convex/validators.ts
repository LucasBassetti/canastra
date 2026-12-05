import { v } from "convex/values";

const play = v.union(
  v.object({ type: v.literal("newMeld"), cardIds: v.array(v.string()) }),
  v.object({ type: v.literal("extendMeld"), meldId: v.string(), cardIds: v.array(v.string()) }),
);

export const actionValidator = v.union(
  v.object({ type: v.literal("drawFromStock") }),
  v.object({ type: v.literal("redrawFirstCard") }),
  v.object({ type: v.literal("takeDiscardPile"), plays: v.array(play) }),
  v.object({
    type: v.literal("commitTurn"),
    plays: v.array(play),
    discard: v.union(v.string(), v.null()),
  }),
  v.object({ type: v.literal("startNextRound") }),
);
