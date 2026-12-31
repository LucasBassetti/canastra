import { describe, expect, it } from "vitest";
import {
  fitMeldCardWidth,
  MELD_CARD_MAX,
  MELD_CARD_MIN,
  MELD_CARD_ZOOM,
  meldWidth,
  rowsNeeded,
} from "./fitMelds";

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

  it("goes up to the zoom size when asked, never wider than the panel", () => {
    expect(fitMeldCardWidth([7, 4], 370, 400, MELD_CARD_ZOOM)).toBe(MELD_CARD_ZOOM);
    const long = fitMeldCardWidth([13], 370, 400, MELD_CARD_ZOOM);
    expect(meldWidth(13, long)).toBeLessThanOrEqual(370);
  });

  it("bottoms out at the minimum when nothing fits", () => {
    expect(fitMeldCardWidth([14, 14, 14, 14, 14, 14], 300, 40)).toBe(MELD_CARD_MIN);
  });
});

describe("meldsHeight", () => {
  it("grows with the rows the melds need", async () => {
    const { meldsHeight } = await import("./fitMelds");
    const one = meldsHeight([4, 3], 46, 370);
    const three = meldsHeight([4, 7, 4, 11, 7, 3], 46, 370);
    expect(three).toBeGreaterThan(one * 2.5);
    expect(meldsHeight([], 46, 370)).toBe(0);
  });
});
