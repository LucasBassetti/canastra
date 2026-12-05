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
});
