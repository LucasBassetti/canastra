import { describe, expect, it } from "vitest";
import { applyAction } from "../engine/game";
import { setupGame } from "../engine/testing";
import type { Action } from "../engine/types";
import { projectView } from "../engine/view";
import { chooseAction } from "./index";
import { analyzeTake } from "./suggest";

const longStock = "S4 S5 S6 S7 S8 S9 D2 C2 D3 D4 D5 C5 C6 C7 C8 C9 C10 CJ CQ CK";
const cleanCanasta = "S3 S4 S5 S6 S7 S8 S9";
const extendsWith = (action: Action, meldId: string) =>
  action.type === "commitTurn"
    ? action.plays
        .filter((p) => p.type === "extendMeld" && p.meldId === meldId)
        .flatMap((p) => p.cardIds)
        .sort()
    : [];

describe("bot puts the first clean canasta before the pile", () => {
  // From a real game: A-2-3-4♥ on the table, 5-6-7♥ in hand, and the pile's top is the other 6♥.
  const game = (melds: string[], pile = "C3 D9 CJ S10 D6 H6", stock = longStock) =>
    setupGame({ hands: { 1: "H5 H6 H7 C9 D3 SK DJ" }, pile, stock, melds: { B: melds } });

  it("draws and completes A-7♥ instead of taking the pile with 5-6-7♥", () => {
    const state = game(["HA H2 H3 H4"]);
    expect(chooseAction(projectView(state, 1))).toEqual({ type: "drawFromStock" });
    const drawn = applyAction(state, 1, { type: "drawFromStock" });
    if (!drawn.ok) throw new Error(drawn.error.code);
    expect(extendsWith(chooseAction(projectView(drawn.state, 1)), "m100")).toEqual(["H5a", "H6a", "H7a"]);
  });

  it("still tells people the pile can be taken", () => {
    expect(analyzeTake(projectView(game(["HA H2 H3 H4"]), 1)).kind).toBe("fits");
  });

  it("takes the pile when the team already has a clean canasta", () => {
    const action = chooseAction(projectView(game(["HA H2 H3 H4", cleanCanasta]), 1));
    expect(action.type).toBe("takeDiscardPile");
  });

  it("takes the pile when its cards complete the canasta anyway", () => {
    // The pile also brings 5♥ and 7♥, so 5-6-7♥ can be laid and A-4♥ still gets its own cards.
    const action = chooseAction(projectView(game(["HA H2 H3 H4"], "C3 D9 H5 H7 D6 H6"), 1));
    expect(action.type).toBe("takeDiscardPile");
  });

  it("takes the pile with an empty stock: drawing isn't an option", () => {
    const action = chooseAction(projectView(game(["HA H2 H3 H4"], "C3 D9 CJ S10 D6 H6", ""), 1));
    expect(action.type).toBe("takeDiscardPile");
  });
});

describe("bot without a clean canasta plays toward one", () => {
  const play = (hand: string, melds: string[]) => {
    const state = setupGame({ hands: { 1: hand }, phase: "play", stock: longStock, melds: { B: melds } });
    return chooseAction(projectView(state, 1));
  };

  it("puts a card that fits two melds on the one closest to a canasta", () => {
    const action = play("H6 C3 D9 SK", ["H3 H4 H5", "H7 H8 H9 H10 HJ HQ"]);
    expect(extendsWith(action, "m101")).toEqual(["H6a"]);
  });

  it("lays the seventh card on a clean meld that has its own 2", () => {
    // From real games: it took the 2♥ for a wild and kept the 7♥ in hand for turns.
    const action = play("H7 C9 D3 SK DJ", ["HA H2 H3 H4 H5 H6"]);
    expect(extendsWith(action, "m100")).toEqual(["H7a"]);
  });

  it("lays the card that sends the 2 home and turns the meld into a clean canasta", () => {
    // From a real game: 3♦ 2♦ 5-8♦ on the table, and it kept the 4♦ in hand for three turns.
    const action = play("D4 C9 H3 SK CJ", ["D3 D2 D5 D6 D7 D8", "C3 C4 C5"]);
    expect(extendsWith(action, "m100")).toEqual(["D4a"]);
  });
});
