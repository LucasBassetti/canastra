import { describe, expect, it } from "vitest";
import { fitMeldCardWidth, MELD_CARD_MAX, MELD_CARD_MIN, rowsNeeded } from "./fitMelds";

describe("fitMeldCardWidth", () => {
  it("uses full-size cards when there is room", () => {
    expect(fitMeldCardWidth([7, 4], 370, 200)).toBe(MELD_CARD_MAX);
  });

  it("shrinks cards so six melds fit in a short panel", () => {
    const lengths = [8, 5, 4, 3, 3, 3];
    const w = fitMeldCardWidth(lengths, 370, 110);
    expect(w).toBeLessThan(MELD_CARD_MAX);
    expect(w).toBeGreaterThanOrEqual(MELD_CARD_MIN);
    const rows = rowsNeeded(lengths, w, 370);
    expect(rows * w * 1.4 + (rows - 1) * 8).toBeLessThanOrEqual(110);
  });

  it("bottoms out at the minimum when nothing fits", () => {
    expect(fitMeldCardWidth([14, 14, 14, 14, 14, 14], 300, 40)).toBe(MELD_CARD_MIN);
  });
});
