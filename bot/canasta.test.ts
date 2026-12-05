import { describe, expect, it } from "vitest";
import { setupGame } from "../engine/testing";
import type { Action } from "../engine/types";
import { projectView } from "../engine/view";
import { chooseAction } from "./index";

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
