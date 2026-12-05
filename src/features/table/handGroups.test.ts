import { describe, expect, it } from "vitest";
import { cardsOf } from "../../../engine/testing";
import { detectHandGroups } from "./handGroups";

const groups = (codes: string) =>
  detectHandGroups(cardsOf(codes)).map((g) => g.cards.map((c) => c.id.slice(0, -1)).join(" "));

describe("detectHandGroups", () => {
  it("finds runs in the player's order", () => {
    expect(groups("H3 H4 H5 C9 SJ SQ SK")).toEqual(["H3 H4 H5", "SJ SQ SK"]);
  });

  it("only groups adjacent cards", () => {
    expect(groups("H3 C9 H4 H5")).toEqual([]);
  });

  it("lets the player decide where the ace goes", () => {
    // Ace next to the King: high ace, and the 2 acts as a wild Jack.
    expect(groups("SQ SK SA S2 S3 S4")).toEqual(["SQ SK SA S2"]);
    // Ace before 2 and 3: low ace, clean run.
    expect(groups("SA S2 S3 SQ SK")).toEqual(["SA S2 S3"]);
  });

  it("counts a joker where the player placed it", () => {
    const [group] = detectHandGroups(cardsOf("D5 D6 JK"));
    expect(group?.points).toBe(30);
    expect(group?.dirty).toBe(true);
  });
});
