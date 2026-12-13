import { describe, expect, it } from "vitest";
import { applyAction } from "../engine/game";
import { setupGame } from "../engine/testing";
import type { Action } from "../engine/types";
import { projectView } from "../engine/view";
import { chooseAction } from "./index";
import { analyzeTake } from "./suggest";

const longStock = "S4 S5 S6 S7 S8 S9 D2 C2 D3 D4 D5 C5 C6 C7 C8 C9 C10 CJ CQ CK";
const extendsMeld = (action: Action, meldId: string) =>
  action.type === "commitTurn" && action.plays.some((p) => p.type === "extendMeld" && p.meldId === meldId);

describe("bot and clean canastas", () => {
  it("starts a separate meld instead of growing a clean canasta", () => {
    const state = setupGame({
      hands: { 1: "H10 HJ HQ C3 D9 SK" },
      phase: "play",
      stock: longStock,
      melds: { B: ["H3 H4 H5 H6 H7 H8 H9"] },
    });
    const action = chooseAction(projectView(state, 1));
    expect(extendsMeld(action, "m100")).toBe(false);
    expect(action.type === "commitTurn" && action.plays.some((p) => p.type === "newMeld")).toBe(true);
  });

  it("keeps a lone card that would only grow the clean canasta", () => {
    const state = setupGame({
      hands: { 1: "H10 C3 D9 SK" },
      phase: "play",
      stock: longStock,
      melds: { B: ["H3 H4 H5 H6 H7 H8 H9"] },
    });
    expect(extendsMeld(chooseAction(projectView(state, 1)), "m100")).toBe(false);
  });

  it("grows the clean canasta when that lets it go out", () => {
    const state = setupGame({
      hands: { 1: "H10 C3" },
      phase: "play",
      stock: longStock,
      melds: { B: ["H3 H4 H5 H6 H7 H8 H9"] },
    });
    const action = chooseAction(projectView(state, 1));
    expect(extendsMeld(action, "m100")).toBe(true);
  });
});

describe("bot keeps runs that can still join a team meld", () => {
  it("holds 5-8♥ when the team has 10-A♥ and only the 9♥ is missing", () => {
    const state = setupGame({
      hands: { 1: "H5 H6 H7 H8 C3 D9 SK S4" },
      phase: "play",
      stock: longStock,
      melds: { B: ["H10 HJ HQ HK HA", "C6 C7 C8"] },
    });
    const action = chooseAction(projectView(state, 1));
    const laysHearts =
      action.type === "commitTurn" &&
      action.plays.some((p) => p.type === "newMeld" && p.cardIds.some((id) => id.startsWith("H")));
    expect(laysHearts).toBe(false);
  });

  it("lays the run late in the round instead of waiting", () => {
    const state = setupGame({
      hands: { 1: "H5 H6 H7 H8 C3 D9 SK S4" },
      phase: "play",
      stock: "S5 S6 S7",
      melds: { B: ["H10 HJ HQ HK HA", "C6 C7 C8"] },
    });
    const action = chooseAction(projectView(state, 1));
    expect(action.type === "commitTurn" && action.plays.some((p) => p.type === "newMeld")).toBe(true);
  });
});

describe("bot and the meld that took the pile", () => {
  const melds = { B: ["S3 S4 S5 S6 S7 S8 S9", "H3 H4 H5 H6 H7"] };
  const wildIn = (action: Action, meldId: string) =>
    action.type === "commitTurn" &&
    action.plays.some((p) => p.type === "extendMeld" && p.meldId === meldId && p.cardIds.includes("JK1"));

  it("doesn't dirty it in the same turn", () => {
    const state = setupGame({ hands: { 1: "JK C4 D10 SK" }, pile: "D9 H8", stock: longStock, melds });
    const taken = applyAction(state, 1, {
      type: "takeDiscardPile",
      plays: [{ type: "extendMeld", meldId: "m101", cardIds: ["H8a"] }],
    });
    if (!taken.ok) throw new Error(taken.error.code);
    expect(wildIn(chooseAction(projectView(taken.state, 1)), "m101")).toBe(false);
  });

  it("would dirty a 6-card meld it didn't just take the pile with", () => {
    const state = setupGame({
      hands: { 1: "JK C4 D10 SK" },
      phase: "play",
      stock: longStock,
      melds: { B: ["S3 S4 S5 S6 S7 S8 S9", "H3 H4 H5 H6 H7 H8"] },
    });
    expect(wildIn(chooseAction(projectView(state, 1)), "m101")).toBe(true);
  });
});

describe("bot stops a clean meld at seven", () => {
  const extendedWith = (hand: string) => {
    const state = setupGame({
      hands: { 1: hand },
      phase: "play",
      stock: longStock,
      melds: { B: ["H3 H4 H5 H6 H7", "C6 C7 C8"] },
    });
    const action = chooseAction(projectView(state, 1));
    if (action.type !== "commitTurn") throw new Error(action.type);
    return action.plays
      .filter((p) => p.type === "extendMeld" && p.meldId === "m100")
      .flatMap((p) => p.cardIds)
      .sort();
  };

  it("extends a 5-card clean meld to 7 and keeps two extra cards to start a new meld", () => {
    expect(extendedWith("H8 H9 H10 HJ C3 D9 SK S4")).toEqual(["H8a", "H9a"]);
  });

  it("adds a single extra card anyway: one card alone rarely starts a meld", () => {
    expect(extendedWith("H8 H9 H10 C3 D9 SK S4")).toEqual(["H10a", "H8a", "H9a"]);
  });
});

describe("bot doesn't dirty a near-clean canasta without a clean one", () => {
  const sixCardMeld = { B: ["H3 H4 H5 H6 H7 H8", "C6 C7 C8"] };
  const wildOnMeld = (action: Action) =>
    action.type === "commitTurn" &&
    action.plays.some((p) => p.type === "extendMeld" && p.meldId === "m100" && p.cardIds.includes("JK1"));

  it("keeps the wild even late in the round when the team has no clean canasta", () => {
    const state = setupGame({
      hands: { 1: "JK C3 D9 SK S4" },
      phase: "play",
      stock: "S5 S6 S7",
      melds: sixCardMeld,
    });
    expect(wildOnMeld(chooseAction(projectView(state, 1)))).toBe(false);
  });

  it("uses the wild once the team already has a clean canasta", () => {
    const state = setupGame({
      hands: { 1: "JK C3 D9 SK S4" },
      phase: "play",
      stock: longStock,
      melds: { B: [...sixCardMeld.B, "D3 D4 D5 D6 D7 D8 D9"] },
    });
    expect(wildOnMeld(chooseAction(projectView(state, 1)))).toBe(true);
  });
});

describe("bot when the stock is empty", () => {
  it("ends the round when the pile doesn't help", () => {
    const state = setupGame({
      hands: { 1: "C3 D9 SK S4" },
      pile: "H5",
      stock: "",
      melds: { B: ["C6 C7 C8"] },
    });
    expect(chooseAction(projectView(state, 1)).type).toBe("endRound");
  });

  it("takes the pile when it fits", () => {
    const state = setupGame({
      hands: { 1: "C3 D9 SK S4" },
      pile: "C9",
      stock: "",
      melds: { B: ["C6 C7 C8"] },
    });
    expect(chooseAction(projectView(state, 1)).type).toBe("takeDiscardPile");
  });
});

describe("bot and small piles that only feed a clean canasta", () => {
  const melds = { B: ["H3 H4 H5 H6 H7 H8 H9", "C6 C7 C8 C9 C10"] };

  it("draws instead of taking a 2-card pile just to grow a finished clean canasta", () => {
    const state = setupGame({ hands: { 1: "S4 D9 SK C3" }, pile: "D5 H10", stock: longStock, melds });
    expect(chooseAction(projectView(state, 1)).type).toBe("drawFromStock");
  });

  it("takes a bigger pile even if it only grows the canasta", () => {
    const state = setupGame({
      hands: { 1: "S4 D9 SK C3" },
      pile: "D5 S6 D7 S8 H10",
      stock: longStock,
      melds,
    });
    expect(chooseAction(projectView(state, 1)).type).toBe("takeDiscardPile");
  });

  it("takes a small pile whose top moves a clean meld toward a canasta", () => {
    const state = setupGame({ hands: { 1: "S4 D9 SK C3" }, pile: "D5 CJ", stock: longStock, melds });
    expect(chooseAction(projectView(state, 1)).type).toBe("takeDiscardPile");
  });
});

describe("taking the pile to grow a meld with cards from the hand", () => {
  // Team B has 3-7♥; the pile's 9♥ joins it only together with the 8♥ in hand.
  const state = () =>
    setupGame({
      hands: { 1: "H8 C3 D9 SK S5 D6" },
      pile: "C4 D10 H9",
      stock: longStock,
      melds: { B: ["H3 H4 H5 H6 H7"] },
    });

  it("the bot takes it, laying the 8♥ with the 9♥", () => {
    const action = chooseAction(projectView(state(), 1));
    expect(action.type).toBe("takeDiscardPile");
    if (action.type === "takeDiscardPile")
      expect(action.plays).toEqual([{ type: "extendMeld", meldId: "m100", cardIds: ["H8a", "H9a"] }]);
  });

  it("the hint tells a person the pile fits", () => {
    expect(analyzeTake(projectView(state(), 1)).kind).toBe("fits");
  });
});

describe("bot locks a big discard pile", () => {
  const withPile = (pile: string) =>
    setupGame({
      hands: { 1: "S3 H9 D4 CK SQ" },
      pile,
      phase: "play",
      stock: longStock,
      melds: { B: ["C4 C5 C6"] },
    });
  const discarded = (action: Action) => (action.type === "commitTurn" ? action.discard : null);

  it("discards a black 3 once the pile reaches 8 cards with it", () => {
    expect(discarded(chooseAction(projectView(withPile("D5 D6 H4 H5 S7 S8 C9"), 1)))).toBe("S3a");
  });

  it("keeps the black 3 while the pile is small", () => {
    expect(discarded(chooseAction(projectView(withPile("D5 D6 H4"), 1)))).not.toBe("S3a");
  });
});
