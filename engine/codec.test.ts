import { describe, expect, it } from "vitest";
import { chooseAction } from "../bot/index";
import { decodeState, decodeView, encodeState, encodeView } from "./codec";
import { applyAction, createGame } from "./game";
import type { GameState } from "./types";
import { projectView } from "./view";

function playFor(actions: number): GameState {
  let s = createGame("codec-test");
  for (let i = 0; i < actions && s.status === "playing"; i++) {
    const seat = s.round.turnSeat;
    const r = applyAction(s, seat, chooseAction(projectView(s, seat)));
    if (!r.ok) throw new Error(r.error.code);
    s = r.state;
  }
  return s;
}

describe("state codec", () => {
  it("round-trips a game in progress exactly", () => {
    const s = playFor(70);
    expect(decodeState(JSON.parse(JSON.stringify(encodeState(s))))).toEqual(s);
  });

  it("stores the game in well under half the space", () => {
    const s = playFor(70);
    expect(JSON.stringify(encodeState(s)).length).toBeLessThan(JSON.stringify(s).length * 0.45);
  });

  it("round-trips every seat's view, and shrinks it for the wire", () => {
    const s = playFor(70);
    for (const seat of [0, 1, 2, 3] as const) {
      const view = projectView(s, seat);
      const wire = JSON.parse(JSON.stringify(encodeView(view)));
      expect(decodeView(wire)).toEqual(view);
      expect(JSON.stringify(wire).length).toBeLessThan(JSON.stringify(view).length * 0.6);
    }
  });

  it("reads documents written before the codec as they are", () => {
    const s = playFor(10);
    expect(decodeState(s)).toBe(s);
  });
});
