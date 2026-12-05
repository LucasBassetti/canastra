import { describe, expect, it } from "vitest";
import { applyAction } from "../engine/game";
import { setupGame } from "../engine/testing";
import { projectView } from "../engine/view";
import { knownHandOf, takeRisk } from "./knowledge";

const cardIn = (view: ReturnType<typeof projectView>, id: string) => view.hand.find((c) => c.id === id)!;

describe("takeRisk", () => {
  it("is certain when the card extends a clean meld of the next player's team", () => {
    const state = setupGame({
      hands: { 0: "H6 C9" },
      melds: { B: ["H3 H4 H5"] },
      turnSeat: 0,
      phase: "play",
    });
    const view = projectView(state, 0);
    expect(takeRisk(view, cardIn(view, "H6a"), 1)).toBe(1);
  });

  it("is zero when every neighbour copy is already visible", () => {
    // Both copies of 6♥, 7♥, 9♥ and 10♥ are in the pile, so 8♥ can't make a clean run.
    const state = setupGame({
      hands: { 0: "H8 C9" },
      pile: "H6 H6 H7 H7 H9 H9 H10 H10",
      turnSeat: 0,
      phase: "play",
    });
    const view = projectView(state, 0);
    expect(takeRisk(view, cardIn(view, "H8a"), 1)).toBe(0);
  });

  it("is lower for a card whose neighbours are mostly visible", () => {
    const state = setupGame({
      hands: { 0: "H8 C8 C9", 1: "D3 D4 D5 S3 S4 S5 S6 S7 S9 SK" },
      pile: "H6 H6 H7 H9 H9 H10",
      turnSeat: 0,
      phase: "play",
    });
    const view = projectView(state, 0);
    expect(takeRisk(view, cardIn(view, "H8a"), 1)).toBeLessThan(takeRisk(view, cardIn(view, "C8a"), 1));
  });

  it("is certain when the next player picked up both neighbours from the pile", () => {
    let state = setupGame({
      hands: { 0: "H8 C9 D4", 1: "S3 S4 S5 D9" },
      stock: "D2 D3",
      pile: "H6 H7 S6",
      melds: { B: ["CQ CK CA"] },
      turnSeat: 1,
    });
    const r = applyAction(state, 1, {
      type: "takeDiscardPile",
      plays: [{ type: "newMeld", cardIds: ["S3a", "S4a", "S5a", "S6a"] }],
    });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    state = r.state;
    state.round.turnSeat = 0;
    state.round.phase = "play";
    const view = projectView(state, 0);
    expect(
      knownHandOf(view, 1)
        .map((c) => c.id)
        .sort(),
    ).toEqual(["H6a", "H7a"]);
    expect(takeRisk(view, cardIn(view, "H8a"), 1)).toBe(1);
  });
});
