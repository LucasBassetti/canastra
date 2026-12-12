import { describe, expect, it } from "vitest";
import type { Card } from "../../../engine/cards";
import { sortHand } from "./sortHand";

const c = (id: string, rank: Card["rank"], suit: Card["suit"]): Card => ({ id, rank, suit });

describe("sortHand", () => {
  it("groups by suit, orders ranks with Ace low and puts jokers last", () => {
    const hand = [
      c("JK1", "JOKER", null),
      c("DKa", "K", "D"),
      c("H2a", "2", "H"),
      c("SAa", "A", "S"),
      c("HAa", "A", "H"),
      c("S10a", "10", "S"),
      c("C3a", "3", "C"),
    ];
    expect(sortHand(hand).map((x) => x.id)).toEqual(["SAa", "S10a", "HAa", "H2a", "C3a", "DKa", "JK1"]);
  });

  it("puts the Ace after the King when the suit has a K and no 2 or 3", () => {
    const hand = [c("HAa", "A", "H"), c("H5a", "5", "H"), c("HKa", "K", "H"), c("HQa", "Q", "H")];
    expect(sortHand(hand).map((x) => x.id)).toEqual(["H5a", "HQa", "HKa", "HAa"]);
  });

  it("keeps the Ace low next to a 2 or 3 of its suit, or without a King", () => {
    const withTwo = [c("HKa", "K", "H"), c("H2a", "2", "H"), c("HAa", "A", "H")];
    expect(sortHand(withTwo).map((x) => x.id)).toEqual(["HAa", "H2a", "HKa"]);
    const noKing = [c("H9a", "9", "H"), c("HAa", "A", "H")];
    expect(sortHand(noKing).map((x) => x.id)).toEqual(["HAa", "H9a"]);
  });

  it("splits two Aces when the suit has cards on both ends", () => {
    const hand = [c("CAa", "A", "C"), c("CKa", "K", "C"), c("C3a", "3", "C"), c("CAb", "A", "C")];
    expect(sortHand(hand).map((x) => x.id)).toEqual(["CAa", "C3a", "CKa", "CAb"]);
  });
});
