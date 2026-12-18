import { describe, expect, it } from "vitest";
import { knownHandOf } from "../bot/knowledge";
import { applyAction } from "./game";
import { noKnownHands, updateKnown } from "./known";
import { setupGame } from "./testing";
import { projectView } from "./view";

describe("known hands", () => {
  it("adds what a seat takes from the pile and drops what it lays down or discards", () => {
    const s = setupGame({
      hands: { 1: "H5 H6 C9 SK" },
      pile: "D4 S8 H7",
      stock: "C10 CJ CQ",
      melds: { B: ["C3 C4 C5"] },
    });
    const took = applyAction(s, 1, {
      type: "takeDiscardPile",
      plays: [{ type: "newMeld", cardIds: ["H5a", "H6a", "H7a"] }],
    });
    if (!took.ok) throw new Error(took.error.code);
    let known = updateKnown(noKnownHands(), took.state.round.log);
    expect(known[1].map((c) => c.id).sort()).toEqual(["D4a", "S8a"]);

    const done = applyAction(took.state, 1, { type: "commitTurn", plays: [], discard: "S8a" });
    if (!done.ok) throw new Error(done.error.code);
    known = updateKnown(known, done.state.round.log.slice(took.state.round.log.length));
    expect(known[1].map((c) => c.id)).toEqual(["D4a"]);

    // A bot reads it from the view instead of scanning the whole round's log.
    const view = { ...projectView(done.state, 0), log: [], known };
    expect(knownHandOf(view, 1).map((c) => c.id)).toEqual(["D4a"]);
  });
});
