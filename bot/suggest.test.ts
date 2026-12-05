import { describe, expect, it } from "vitest";
import { setupGame } from "../engine/testing";
import { projectView } from "../engine/view";
import { analyzeTake } from "./suggest";

const analyze = (s: Parameters<typeof setupGame>[0]) => analyzeTake(projectView(setupGame(s), 1));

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
