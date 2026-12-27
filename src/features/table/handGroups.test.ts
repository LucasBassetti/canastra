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
    // Ace next to the King: high ace; the 2 then starts its own clean run with the 3 and 4.
    expect(groups("SQ SK SA S2 S3 S4")).toEqual(["SQ SK SA", "S2 S3 S4"]);
    // Ace before 2 and 3: low ace, clean run.
    expect(groups("SA S2 S3 SQ SK")).toEqual(["SA S2 S3"]);
  });

  it("keeps a 2 for the clean run of its suit instead of using it as a wild before it", () => {
    // J♣ Q♣ K♣ 2♠ 3♠ 4♠ 2♦ 6♠: the 2♠ belongs with 3♠ 4♠, not on J♣ Q♣ K♣ (and the 2♦
    // stands in for the 5♠ to reach the 6♠).
    expect(groups("CJ CQ CK S2 S3 S4 D2 S6")).toEqual(["CJ CQ CK", "S2 S3 S4 D2 S6"]);
    expect(groups("CJ CQ CK S2 S3 S4 D9")).toEqual(["CJ CQ CK", "S2 S3 S4"]);
  });

  it("still uses a wild when it doesn't cost a clean run", () => {
    expect(groups("C9 C10 JK H3 H4")).toEqual(["C9 C10 JK"]);
  });

  it("counts a joker where the player placed it", () => {
    const [group] = detectHandGroups(cardsOf("D5 D6 JK"));
    expect(group?.points).toBe(30);
    expect(group?.dirty).toBe(true);
  });

  it("prefers one big run to several small ones (9♣ to A♣ is one meld)", () => {
    expect(groups("C9 C10 CJ CQ CK CA")).toEqual(["C9 C10 CJ CQ CK CA"]);
  });

  it("uses a wild to make a longer meld instead of keeping a short clean one", () => {
    // 4♦ 5♦ 6♦ with the 2♦ as the 7♦, then 8♦: five cards, not just 4-5-6.
    expect(groups("D4 D5 D6 D2 D8 DQ JK")).toEqual(["D4 D5 D6 D2 D8"]);
    // 3♦ with the 2♦ as the 4♦, then 5-6-7.
    expect(groups("D3 D2 D5 D6 D7 DJ JK")).toEqual(["D3 D2 D5 D6 D7"]);
  });

  it("keeps a 2 in its own suit before lending it to another", () => {
    // The reported hand: the 2♦ belongs with 3♦ 4♦ 5♦, not in 10♣ J♣ K♣ A♣.
    expect(groups("H2 H7 CA C2 C3 C5 C10 CJ CK CA D2 D3 D4 D5 JK")).toEqual(["CA C2 C3", "D2 D3 D4 D5"]);
    // Also when its own suit only makes a dirty meld.
    expect(groups("C10 CJ CK CA D2 D3 JK D5")).toEqual(["D2 D3 JK D5"]);
    // With nothing of its own suit around, it still helps the other run.
    expect(groups("C10 CJ CK CA D2 D9")).toEqual(["C10 CJ CK CA D2"]);
  });

  it("doesn't dirty a clean run just to make it longer", () => {
    expect(groups("D2 D3 D4 D5 JK")).toEqual(["D2 D3 D4 D5"]);
    expect(groups("D2 D3 D4 D5 D6 D7 JK")).toEqual(["D2 D3 D4 D5 D6 D7"]);
    expect(groups("JK H7 H8 H9 H10")).toEqual(["H7 H8 H9 H10"]);
    // Bridging a gap is worth it.
    expect(groups("D3 D4 D5 JK D7")).toEqual(["D3 D4 D5 JK D7"]);
  });
});
