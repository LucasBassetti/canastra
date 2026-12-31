import { describe, expect, it } from "vitest";
import { type Card, cardPoints, createDeck } from "../engine/cards";
import { arrangeMeld, isDirty } from "../engine/melds";
import { setupGame } from "../engine/testing";
import { projectView } from "../engine/view";
import { planTake } from "./index";
import { mostOpeningPoints } from "./opening";
import { analyzeTake, maxOpeningPoints } from "./suggest";

const analyze = (s: Parameters<typeof setupGame>[0]) => analyzeTake(projectView(setupGame(s), 1));

/** Hands from two suits and the jokers (many melds to combine), always the same ones. */
function randomHands(count: number, size: number): Card[][] {
  let seed = 7;
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const deck = createDeck().filter((c) => c.suit !== "D" && c.suit !== "C");
  return Array.from({ length: count }, () => {
    const left = [...deck];
    return Array.from({ length: size }, () => left.splice(Math.floor(random() * left.length), 1)[0] as Card);
  });
}

/** The same answer the slow way: every subset that is a meld, in every combination. */
function bruteForcePoints(cards: readonly Card[], keep: number, firstIsPileTop: boolean): number {
  const at = (mask: number) => cards.filter((_, i) => mask & (1 << i));
  const melds: Array<{ mask: number; clean: boolean }> = [];
  for (let mask = 1; mask < 1 << cards.length; mask++) {
    const arrangement = arrangeMeld(at(mask));
    if (arrangement) melds.push({ mask, clean: !isDirty(arrangement) });
  }
  let best = 0;
  const seen = new Set<string>();
  const lay = (used: number, canasta: boolean) => {
    if (seen.has(`${used}${canasta}`)) return;
    seen.add(`${used}${canasta}`);
    const laid = at(used);
    if (cards.length - laid.length >= keep || canasta)
      best = Math.max(
        best,
        laid.reduce((sum, c) => sum + cardPoints(c), 0),
      );
    for (const m of melds)
      if (!(m.mask & used)) lay(used | m.mask, canasta || (m.clean && at(m.mask).length >= 7));
  };
  if (!firstIsPileTop) lay(0, false);
  else for (const m of melds) if (m.clean && m.mask & 1) lay(m.mask, at(m.mask).length >= 7);
  return best;
}

describe("analyzeTake", () => {
  it("reports an empty or locked pile", () => {
    expect(analyze({ hands: { 1: "H4 H5" } }).kind).toBe("empty");
    expect(analyze({ hands: { 1: "H4 H5" }, pile: "D9 S3" }).kind).toBe("locked");
  });

  it("reports a card that fits nothing", () => {
    expect(analyze({ hands: { 1: "H4 H5 C9" }, pile: "DK", opened: { B: true } }).kind).toBe("noFit");
  });

  it("suggests a legal take when the team has opened", () => {
    const r = analyze({ hands: { 1: "H4 H5 C9 D4" }, pile: "H6", opened: { B: true } });
    expect(r.kind).toBe("fits");
    if (r.kind === "fits") expect(r.plays[0]?.cardIds).toContain("H6a");
  });

  it("says how many points are missing to open with the pile", () => {
    const r = analyze({ hands: { 1: "H4 H5 C9 D2" }, pile: "H6" });
    expect(r).toEqual({ kind: "needsPoints", have: 15, need: 80 });
  });

  it("counts a natural 2 with a wild (A♥ 2♥ + 2♥) toward the opening", () => {
    // Opening minimum 100: Q♣ K♣ + A♣ from the pile (35) + A♥ 2♥ 2♥ (35) + J♦ Q♦ 2♠ (30).
    const state = setupGame({
      hands: { 1: "S3 S9 HA H2 S2 H6 H9 C6 C2 C8 CQ CK DJ DQ H2" },
      pile: "D9 CA",
    });
    state.round.openingMinimum.B = 100;
    const r = analyzeTake(projectView(state, 1));
    expect(r.kind).toBe("fits");
  });

  it("keeps a 2 out of the pile's run when another meld needs it to open", () => {
    // 3♥ 4♥ 5♥ (15) + 10♥ J♥ 2♥ (30) + Q♣ K♣ A♣ (35) + Q♦ K♦ A♦ (35) = 115. The longest run with
    // the 4♥ takes the 2♥ too and leaves only 90.
    const state = setupGame({
      hands: { 1: "S8 H3 H5 H10 HJ H2 C4 C5 CQ CK CA D8 DQ DK DA" },
      pile: "C8 D9 S6 C6 D7 S10 C10 D10 H4",
    });
    state.round.openingMinimum.B = 100;
    const view = projectView(state, 1);
    const r = analyzeTake(view);
    expect(r.kind).toBe("fits");
    if (r.kind === "fits") expect(r.plays[0]?.cardIds.sort()).toEqual(["H3a", "H4a", "H5a"]);
    expect(maxOpeningPoints(view, true)).toBe(115);
    // The bot sees the same take.
    expect(planTake(view, view.discardPile.at(-1) as Card)).not.toBeNull();

    state.round.openingMinimum.B = 120;
    expect(analyzeTake(projectView(state, 1))).toEqual({ kind: "needsPoints", have: 115, need: 120 });
  });

  it("takes with a shorter run when the longest would empty the hand", () => {
    // Opened, no clean canasta, one-card pile: 3♥–6♥ would leave nothing to discard and keep.
    const r = analyze({ hands: { 1: "H3 H4 H5 C9" }, pile: "H6", opened: { B: true } });
    expect(r.kind).toBe("fits");
    if (r.kind === "fits") expect(r.plays[0]?.cardIds.sort()).toEqual(["H4a", "H5a", "H6a"]);
  });

  it("finds the most points any set of melds can open with", () => {
    for (const hand of randomHands(60, 9)) {
      expect(mostOpeningPoints({ hand, keepInHand: 2 })).toBe(bruteForcePoints(hand, 2, false));
      const [top, ...rest] = hand as [Card, ...Card[]];
      expect(mostOpeningPoints({ hand: rest, keepInHand: 1, top })).toBe(bruteForcePoints(hand, 1, true));
    }
  });

  it("doesn't count a canasta bonus toward the pile opening", () => {
    // The pile's 9♥ completes 3♥–9♥ (45 card points); the +500 bonus doesn't help reach 80.
    const r = analyze({ hands: { 1: "H3 H4 H5 H6 H7 H8 C9 D4" }, pile: "H9" });
    expect(r).toEqual({ kind: "needsPoints", have: 45, need: 80 });
  });

  it("finds a 120 opening that needs a wild on a hand run and keeps two cards", () => {
    // 5♠6♠7♠+8♠ (25) · 10♥J♥Q♥ (30) · 3♦4♦5♦+2♥ (25) · J♦ JK K♦ (40) = 120; K♣ and 2♠ stay in hand.
    const state = setupGame({
      hands: { 1: "S5 S6 S7 H10 HJ S2 HQ CK H2 D3 D4 D5 DJ JK DK" },
      pile: "S8",
    });
    state.round.openingMinimum.B = 120;
    const r = analyzeTake(projectView(state, 1));
    expect(r.kind).toBe("fits");
  });

  it("tries every dirty run for each wild (two 2♠ for J♥ Q♥ and 10♣ Q♣)", () => {
    // 2♦ 3♦ + 4♦ from the pile (20) · J♥ 2♠ Q♥ (30) · 10♣ 2♠ Q♣ (30) = 80.
    const r = analyze({
      hands: { 1: "S3 S4 S8 H6 H8 HJ S2 HQ C10 S2 CQ D3 D2 D9 DQ" },
      pile: "C5 D4",
    });
    expect(r.kind).toBe("fits");
  });

  it("opens with clean melds when they reach the minimum, even if a dirty one scores more", () => {
    // H4 H5 + H6 (15) · S♠ J-A (45) · D9 D10 DJ (30) = 90 clean; CQ CK JK (40) stays in hand.
    const r = analyze({ hands: { 1: "H4 H5 SJ SQ SK SA D9 D10 DJ CQ CK JK C3" }, pile: "H6" });
    expect(r.kind).toBe("fits");
    if (r.kind === "fits") expect(r.plays.flatMap((p) => p.cardIds)).not.toContain("JK1");
  });

  it("prefers a dirty meld a same-suit 2 can clean over one with a joker", () => {
    // 15 + 45 = 60; 20 more: D2 D4 D5 (the 2♦ waits for the 3♦) instead of C8 C9 JK.
    const r = analyze({ hands: { 1: "H4 H5 SJ SQ SK SA D2 D4 D5 C8 C9 JK S3" }, pile: "H6" });
    expect(r.kind).toBe("fits");
    if (r.kind === "fits") {
      const ids = r.plays.flatMap((p) => p.cardIds);
      expect(ids).toContain("D2a");
      expect(ids).not.toContain("JK1");
    }
  });

  it("uses the pile's ace even when the hand holds the other copy of it", () => {
    // Hand A♣ Q♣ K♣ and the pile's A♣: Q♣ K♣ + the pile's A♣ is a clean run. Reaching 120:
    // Q♣ K♣ A♣ (35) · 5♠ 6♠ 7♠ 8♠ (25) · J♦ Q♦ JK (40) · 5♥ 2♥ 7♥ (20).
    const state = setupGame({
      hands: { 1: "S2 S5 S6 S7 S8 H2 H5 H7 CA CQ CK D2 DJ DQ JK" },
      pile: "D9 S3 H9 CA",
    });
    state.round.openingMinimum.B = 120;
    const r = analyzeTake(projectView(state, 1));
    expect(r.kind).toBe("fits");
    if (r.kind === "fits") expect(r.plays.flatMap((p) => p.cardIds)).toContain("CAb");
  });

  it("suggests an opening when the hand reaches the minimum", () => {
    const r = analyze({ hands: { 1: "H4 H5 SJ SQ SK SA D9 D10 DJ C3 C8" }, pile: "H6" });
    expect(r.kind).toBe("fits");
  });

  it("reports a fitting card that can't be taken because the hand would be too small", () => {
    expect(analyze({ hands: { 1: "H4 H5 C9" }, pile: "H6", opened: { B: true } }).kind).toBe("blocked");
  });

  it("uses the pile's card even when the hand holds the other copy of it", () => {
    // Real game: hand has J♥ and the pile's top is the other J♥. 10♥ J♥(pile) Q♥ is clean,
    // and with 5♦ 6♦ + wild and Q♦ Joker A♦ the opening reaches 80.
    const r = analyze({
      hands: { 1: "SK H3 HJ H6 H10 HQ CQ C5 C6 D5 D6 C2 DQ JK DA" },
      pile: "S9 HJ",
    });
    expect(r.kind).toBe("fits");
    if (r.kind === "fits") expect(r.plays[0]?.cardIds).toContain("HJb");
  });
});

describe("analyzeTake suggestion size", () => {
  it("suggests only the melds needed to open, highest points first", () => {
    // Top 6♥ with 4♥ 5♥ (15 pts) + J♠ Q♠ K♠ A♠ (45) + 8♦ 9♦ 10♦ (30) + 3♣ 4♣ 5♣ (15). Need 80.
    const r = analyze({
      hands: { 1: "H4 H5 SJ SQ SK SA D8 D9 D10 C3 C4 C5 S2 D3" },
      pile: "H6",
    });
    expect(r.kind).toBe("fits");
    if (r.kind !== "fits") return;
    // 15 + 45 + 30 = 90 ≥ 80: the 3♣ 4♣ 5♣ run stays in hand.
    expect(r.plays).toHaveLength(3);
    expect(r.plays.flatMap((p) => p.cardIds)).not.toContain("C3a");
  });
});
