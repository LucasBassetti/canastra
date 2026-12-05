import { describe, expect, it } from "vitest";
import { arrangeMeld, canastaBonus, isCleanCanasta, isDirty, meldPoints } from "./melds";
import { cardsOf } from "./testing";

const positions = (codes: string) => {
  const m = arrangeMeld(cardsOf(codes));
  return m ? m.slots.map((s) => `${s.card.rank}${s.isWild ? "*" : ""}@${s.position}`) : null;
};

describe("arrangeMeld", () => {
  it("accepts a clean 3-card run in any order", () => {
    expect(positions("H5 H3 H4")).toEqual(["3@3", "4@4", "5@5"]);
  });

  it("rejects runs shorter than 3", () => {
    expect(arrangeMeld(cardsOf("H3 H4"))).toBeNull();
  });

  it("rejects mixed suits", () => {
    expect(arrangeMeld(cardsOf("H3 H4 S5"))).toBeNull();
  });

  it("rejects gaps without a wild", () => {
    expect(arrangeMeld(cardsOf("H3 H4 H6"))).toBeNull();
  });

  it("rejects duplicate ranks", () => {
    expect(arrangeMeld(cardsOf("H3 H4 H4"))).toBeNull();
  });

  it("uses a joker to fill a gap", () => {
    expect(positions("H3 JK H5")).toEqual(["3@3", "JOKER*@4", "5@5"]);
  });

  it("puts a gap-less wild on the high end", () => {
    expect(positions("H3 H4 JK")).toEqual(["3@3", "4@4", "JOKER*@5"]);
  });

  it("puts a same-suit 2 on the low end, next to where it would turn natural", () => {
    // 4♥ 5♥ 6♥ + 2♥ shows as 2 4 5 6: a 3♥ later makes it clean (2♥ back at its own slot).
    expect(positions("H4 H5 H6 H2")).toEqual(["2*@3", "4@4", "5@5", "6@6"]);
    expect(positions("H4 H5 H6 H2 H3")).toEqual(["2@2", "3@3", "4@4", "5@5", "6@6"]);
  });

  it("never holds a same-suit 2 as a wild in its own natural slot", () => {
    // A dirty canasta must keep its wild: 3♥..9♥ + 2♥ goes high (as 10♥), not at slot 2.
    const m = arrangeMeld(cardsOf("H3 H4 H5 H6 H7 H8 H9 H2"), { keepDirty: true });
    expect(m?.slots.at(-1)).toMatchObject({ position: 10, isWild: true });
  });

  it("keeps an off-suit 2 on the high end", () => {
    expect(positions("H4 H5 H6 S2")).toEqual(["4@4", "5@5", "6@6", "2*@7"]);
  });

  it("puts the wild on the low end when the run ends at Ace high", () => {
    expect(positions("HQ HK HA JK")).toEqual(["JOKER*@11", "Q@12", "K@13", "A@14"]);
  });

  it("allows at most one wild", () => {
    expect(arrangeMeld(cardsOf("H3 JK JK H6"))).toBeNull();
    expect(arrangeMeld(cardsOf("H3 S2 JK H6"))).toBeNull();
  });

  it("needs at least two natural cards", () => {
    expect(arrangeMeld(cardsOf("H3 JK S2"))).toBeNull();
  });

  it("treats a same-suit 2 in its natural slot as natural (clean)", () => {
    expect(positions("HA H2 H3")).toEqual(["A@1", "2@2", "3@3"]);
    expect(isDirty(arrangeMeld(cardsOf("HA H2 H3"))!)).toBe(false);
  });

  it("treats a 2 of another suit as wild", () => {
    expect(positions("HA S2 H3")).toEqual(["A@1", "2*@2", "3@3"]);
  });

  it("treats a same-suit 2 out of place as wild", () => {
    expect(positions("H3 H2 H5")).toEqual(["3@3", "2*@4", "5@5"]);
  });

  it("lets a natural 2 and a wild 2 share a run", () => {
    expect(positions("H2 H3 S2 H5")).toEqual(["2@2", "3@3", "2*@4", "5@5"]);
  });

  it("re-arranging a wild 2 into its natural slot makes the run clean", () => {
    // 3♥ 2♥(as 4) 5♥ + 4♥  ->  2♥ 3♥ 4♥ 5♥
    expect(positions("H3 H2 H5 H4")).toEqual(["2@2", "3@3", "4@4", "5@5"]);
  });

  it("uses the Ace low or high, never wrapping", () => {
    expect(positions("HA H2 H3")?.[0]).toBe("A@1");
    expect(positions("HQ HK HA")?.at(-1)).toBe("A@14");
    // K A 2 never wraps: the 2 can only act as a wild Queen.
    expect(positions("HK HA H2")).toEqual(["2*@12", "K@13", "A@14"]);
    expect(arrangeMeld(cardsOf("HK HA H2 H3"))).toBeNull();
  });

  it("accepts the full 14-card run from Ace to Ace", () => {
    const run = positions("HA H2 H3 H4 H5 H6 H7 H8 H9 H10 HJ HQ HK HA");
    expect(run).toHaveLength(14);
    expect(run?.[0]).toBe("A@1");
    expect(run?.at(-1)).toBe("A@14");
  });

  it("rejects a 2 that is not a natural nor a usable wild", () => {
    expect(arrangeMeld(cardsOf("H3 H4 S2 JK"))).toBeNull();
  });
});

describe("meld scoring", () => {
  it("adds 500 to a clean canasta", () => {
    const meld = arrangeMeld(cardsOf("C6 C7 C8 C9 C10 CJ CQ"))!;
    expect(isCleanCanasta(meld)).toBe(true);
    expect(canastaBonus(meld)).toBe(500);
    expect(meldPoints(meld)).toBe(5 + 5 + 10 * 5 + 500);
  });

  it("adds 250 to a dirty canasta", () => {
    const meld = arrangeMeld(cardsOf("D5 D6 JK D8 D9 D10 DJ"))!;
    expect(isCleanCanasta(meld)).toBe(false);
    expect(canastaBonus(meld)).toBe(250);
    expect(meldPoints(meld)).toBe(5 + 5 + 20 + 10 * 4 + 250);
  });

  it("has no bonus under 7 cards", () => {
    expect(canastaBonus(arrangeMeld(cardsOf("D5 D6 D7"))!)).toBe(0);
  });
});
