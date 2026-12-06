import { describe, expect, it } from "vitest";
import { setupGame } from "../engine/testing";
import { projectView } from "../engine/view";
import { chooseAction } from "./index";

// Seat 1 (team B) to play. 9♠ 10♠ J♠ Q♠ K♠ + 8♥ 9♥ 10♥ J♥ = 85 points of clean runs: enough to open from hand.
const OPENING_HAND = "S9 S10 SJ SQ SK H8 H9 H10 HJ C4 D6";
const longStock = "S4 S5 S6 S7 S8 S2 D2 C2 D3 D4 D5 C5 C6 C7 C8 C9 C10 CJ CQ CK";

describe("bot opening strategy", () => {
  it("holds its melds instead of opening from hand early in the round", () => {
    const state = setupGame({ hands: { 1: OPENING_HAND }, phase: "play", stock: longStock });
    const action = chooseAction(projectView(state, 1));
    expect(action.type).toBe("commitTurn");
    if (action.type === "commitTurn") expect(action.plays).toEqual([]);
  });

  it("opens by taking the discard pile when the top card fits a clean run", () => {
    const state = setupGame({ hands: { 1: OPENING_HAND }, pile: "D9 C3 D8 S3 DK HQ", stock: longStock });
    const action = chooseAction(projectView(state, 1));
    expect(action.type).toBe("takeDiscardPile");
  });

  it("waits for the pile to grow before opening through it early in the round", () => {
    const state = setupGame({ hands: { 1: OPENING_HAND }, pile: "D9 HQ", stock: longStock });
    expect(chooseAction(projectView(state, 1)).type).toBe("drawFromStock");
  });

  it("takes a small pile when the stock is running out", () => {
    const state = setupGame({ hands: { 1: OPENING_HAND }, pile: "D9 HQ", stock: "S4 S5 S6" });
    expect(chooseAction(projectView(state, 1)).type).toBe("takeDiscardPile");
  });

  it("opens from hand when the stock is running out", () => {
    const state = setupGame({ hands: { 1: OPENING_HAND }, phase: "play", stock: "S4 S5 S6" });
    const action = chooseAction(projectView(state, 1));
    expect(action.type === "commitTurn" && action.plays.length > 0).toBe(true);
  });

  it("opens from hand when the other team already has a clean canasta", () => {
    const state = setupGame({
      hands: { 1: OPENING_HAND },
      phase: "play",
      stock: longStock,
      melds: { A: ["D7 D8 D9 D10 DJ DQ DK"] },
    });
    const action = chooseAction(projectView(state, 1));
    expect(action.type === "commitTurn" && action.plays.length > 0).toBe(true);
  });
});
