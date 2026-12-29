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

  it("would dirty a 6-card meld it didn't just take the pile with (late in the round)", () => {
    const state = setupGame({
      hands: { 1: "JK C4 D10 SK" },
      phase: "play",
      stock: "S5 S6 S7",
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

  it("keeps the wild mid-round even with a clean canasta: the meld can still turn clean", () => {
    const state = setupGame({
      hands: { 1: "JK C3 D9 SK S4" },
      phase: "play",
      stock: longStock,
      melds: { B: [...sixCardMeld.B, "D3 D4 D5 D6 D7 D8 D9"] },
    });
    expect(wildOnMeld(chooseAction(projectView(state, 1)))).toBe(false);
  });

  it("uses the wild late in the round once the team has a clean canasta", () => {
    const state = setupGame({
      hands: { 1: "JK C3 D9 SK S4" },
      phase: "play",
      stock: "S5 S6 S7",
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

describe("the pile's top card has to fit a meld on its own", () => {
  // Team B has 3-6♣; the pile's A♣ would only join it through the 2♣ in hand (REGRAS §6.2).
  const state = () =>
    setupGame({
      hands: { 1: "C2 D9 SK S5 D6 H8" },
      pile: "C4 D10 CA",
      stock: longStock,
      melds: { B: ["C3 C4 C5 C6"] },
    });

  it("the bot doesn't take it", () => {
    expect(chooseAction(projectView(state(), 1)).type).toBe("drawFromStock");
  });

  it("the hint doesn't say it fits", () => {
    expect(analyzeTake(projectView(state(), 1)).kind).toBe("noFit");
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

describe("bot keeps its wilds for later and goes out with a reason", () => {
  const cleanCanasta = "D3 D4 D5 D6 D7 D8 D9";
  const newDirtyMeld = (action: Action) =>
    action.type === "commitTurn" &&
    action.plays.some((p) => p.type === "newMeld" && p.cardIds.includes("JK1"));

  it("doesn't start a dirty meld mid-round", () => {
    const state = setupGame({
      hands: { 1: "JK H9 H10 C4 SK D2 S8" },
      phase: "play",
      stock: longStock,
      melds: { B: [cleanCanasta] },
    });
    expect(newDirtyMeld(chooseAction(projectView(state, 1)))).toBe(false);
  });

  it("starts it near the end of the stock", () => {
    const state = setupGame({
      hands: { 1: "JK H9 H10 C4 SK D2 S8" },
      phase: "play",
      stock: "S5 S6 S7 C9 C10",
      melds: { B: [cleanCanasta] },
    });
    expect(newDirtyMeld(chooseAction(projectView(state, 1)))).toBe(true);
  });

  // Seat 1 could lay H8 H9 H10 and go out by discarding S5.
  const readyToGoOut = (theirMelds: string[]) =>
    setupGame({
      hands: { 1: "H8 H9 H10 S5" },
      phase: "play",
      stock: longStock,
      melds: { B: [cleanCanasta], A: theirMelds },
    });
  const wentOut = (action: Action) =>
    action.type === "commitTurn" &&
    action.plays.flatMap((p) => p.cardIds).length + (action.discard ? 1 : 0) === 4;

  it("goes out when the other team has no clean canasta (they take −250)", () => {
    expect(wentOut(chooseAction(projectView(readyToGoOut(["C3 C4 C5"]), 1)))).toBe(true);
  });

  it("keeps playing when they already have a clean canasta and the stock is far from over", () => {
    expect(wentOut(chooseAction(projectView(readyToGoOut(["C3 C4 C5 C6 C7 C8 C9"]), 1)))).toBe(false);
  });
});

describe("bot keeps a dirty meld cleanable", () => {
  // 2♣ 4♣ 5♣ 6♣ 7♣: the 2♣ stands in for the 3♣. A 3♣ would send it home and clean the meld.
  const cleanable = (hand: string, stock = longStock) =>
    setupGame({ hands: { 1: hand }, phase: "play", stock, melds: { B: ["C2 C4 C5 C6 C7", "H9 H10 HJ"] } });
  const laidOnClubs = (action: Action) =>
    action.type === "commitTurn"
      ? action.plays.filter((p) => p.type === "extendMeld" && p.meldId === "m100").flatMap((p) => p.cardIds)
      : [];

  it("doesn't add a 9♣, which would pin the 2♣ in the 8♣'s spot", () => {
    expect(laidOnClubs(chooseAction(projectView(cleanable("C9 D4 SK H5 S6"), 1)))).toEqual([]);
  });

  it("adds the 3♣ that cleans it, and an 8♣ that doesn't get in the way", () => {
    expect(laidOnClubs(chooseAction(projectView(cleanable("C3 D4 SK H5 S6"), 1)))).toEqual(["C3a"]);
    // 8♣ and 9♣ together would make it a 7-card dirty canasta, which can't turn clean anymore.
    expect(laidOnClubs(chooseAction(projectView(cleanable("C8 C9 D4 SK S6"), 1)))).toEqual(["C8a"]);
  });

  it("adds the 9♣ late in the round", () => {
    expect(laidOnClubs(chooseAction(projectView(cleanable("C9 D4 SK H5 S6", "S5 S6 S7"), 1)))).toEqual([
      "C9a",
    ]);
  });
});

describe("bot doesn't start dirty melds without a clean canasta", () => {
  // 3♥ 4♥ 5♥ 6♥ on the table; the 2♣ and 8♥ in hand could make it 3-4-5-6-2-8 (dirty).
  const state = (stock: string, clean: boolean) =>
    setupGame({
      hands: { 1: "C2 H8 D4 SK D9 S6" },
      phase: "play",
      stock,
      melds: { B: clean ? ["C3 C4 C5 C6 C7 C8 C9", "H3 H4 H5 H6"] : ["H3 H4 H5 H6"] },
    });
  const usesWild = (action: Action) =>
    action.type === "commitTurn" && action.plays.some((p) => p.cardIds.includes("C2a"));

  it("keeps the wild late in the round while the team has no clean canasta", () => {
    expect(usesWild(chooseAction(projectView(state("S5 S7 S8", false), 1)))).toBe(false);
  });

  it("keeps it mid-round even with a clean canasta", () => {
    expect(usesWild(chooseAction(projectView(state(longStock, true), 1)))).toBe(false);
  });

  it("lays it late once the clean canasta is secured", () => {
    expect(usesWild(chooseAction(projectView(state("S5 S7 S8", true), 1)))).toBe(true);
  });
});

describe("bot saves its locks for the end of the round", () => {
  const discarded = (action: Action) => (action.type === "commitTurn" ? action.discard : null);

  it("without a clean canasta, keeps the 2♦ to lock the pile instead of laying it on a dirty meld", () => {
    // From a real game: it laid 7♦ 4♦ 2♦ on the 2♦ 5♦ 6♦ and then gave the pile away with the A♥.
    const state = setupGame({
      hands: { 3: "D7 D2 C8 D4 HA", 0: "S9" },
      phase: "play",
      turnSeat: 3,
      stock: "S5 S6",
      pile: "H5 H4 H3",
      melds: { A: ["H9 H10 HJ HQ HK"], B: ["D2 D5 D6", "CJ CQ CK"] },
    });
    const action = chooseAction(projectView(state, 3));
    expect(discarded(action)).toMatch(/^D2/);
  });

  it("locks a big pile with its last 2 rather than risking a natural card", () => {
    // From a real game: 2♥ K♣ in hand, 42 cards on the pile, and it discarded the K♣.
    const state = setupGame({
      hands: { 3: "H2 CK", 0: "CJ CQ S9 S8 H7" },
      phase: "play",
      turnSeat: 3,
      stock: "S5 S6 S7 S4",
      pile: "D3 D4 D7 D8 D9 D10 H3 H4 H5 H6 S10 SJ SQ C4 C5 C6 C7 C8 C9",
      melds: { B: ["C3 C4 C5 C6 C7 C8 C9"] },
    });
    expect(discarded(chooseAction(projectView(state, 3)))).toBe("H2a");
  });

  it("keeps the 2 earlier in the round", () => {
    const state = setupGame({
      hands: { 1: "H2 CK D5 S9 H8" },
      phase: "play",
      stock: longStock,
      pile: "D3 D8",
      melds: { B: ["C4 C5 C6"] },
    });
    expect(discarded(chooseAction(projectView(state, 1)))).not.toBe("H2a");
  });
});

describe("bot waits before dirtying a six-card clean meld", () => {
  const eleven = "S10 SJ SQ SK C5 C6 C7 C8 H9 H10 HJ";
  const manyCards = "S4 S5 S6 S7 S8 S9 C9 C10";
  const clean = "D3 D4 D5 D6 D7 D8 D9";
  const dirtied = (options: {
    stock?: string;
    partner?: string;
    rival?: string;
    theirs?: string[];
    hand?: string;
  }) => {
    const state = setupGame({
      hands: {
        0: options.rival ?? manyCards,
        1: options.hand ?? "JK C3 D10 SK S4",
        2: "H3 H4 D5 D6 S8 S9 C9 C10",
        3: options.partner ?? "S5 S6 S7 D3 D4 CJ CQ",
      },
      phase: "play",
      stock: options.stock ?? eleven,
      melds: { B: ["H3 H4 H5 H6 H7 H8", clean], A: options.theirs ?? [] },
    });
    const sixCards = state.round.melds.B.find((m) => m.slots.length === 6)?.id;
    const action = chooseAction(projectView(state, 1));
    return (
      action.type === "commitTurn" &&
      action.plays.some((p) => p.type === "extendMeld" && p.meldId === sixCards && p.cardIds.includes("JK1"))
    );
  };

  it("keeps the joker with 11 cards in the stock and nobody close to going out", () => {
    expect(dirtied({})).toBe(false);
  });

  it("lays it when the partner has few cards and may go out", () => {
    expect(dirtied({ partner: "CJ CQ S5" })).toBe(true);
  });

  it("lays it when a rival has few cards and their team has a clean canasta", () => {
    expect(
      dirtied({
        rival: "S4 S5",
        theirs: ["C4 C5 C6 C7 C8 C9 C10"],
        stock: "S10 SJ SQ SK H9 H10 HJ DQ DK S3 CK",
      }),
    ).toBe(true);
  });

  it("keeps it when that rival's team has no clean canasta: they can't go out", () => {
    expect(dirtied({ rival: "S4 S5", theirs: ["C4 C5 C6"] })).toBe(false);
  });

  it("lays it near the end of the stock", () => {
    expect(dirtied({ stock: "S10 SJ SQ SK H9 H10 HJ DQ" })).toBe(true);
  });

  it("lays it when that lets the bot go out", () => {
    expect(dirtied({ hand: "JK S4" })).toBe(true);
  });
});

describe("bot that empties its hand taking the pile", () => {
  it("goes out, even when it would rather keep playing", () => {
    const state = setupGame({
      hands: { 1: "H2 H4" },
      pile: "H3",
      stock: longStock,
      melds: { A: ["C3 C4 C5 C6 C7 C8 C9"], B: ["D3 D4 D5 D6 D7 D8 D9"] },
    });
    const taken = applyAction(state, 1, chooseAction(projectView(state, 1)));
    if (!taken.ok) throw new Error(taken.error.code);
    expect(taken.state.round.hands[1]).toHaveLength(0);
    const done = applyAction(taken.state, 1, chooseAction(projectView(taken.state, 1)));
    if (!done.ok) throw new Error(done.error.code);
    expect(done.state.status).not.toBe("playing");
  });
});
