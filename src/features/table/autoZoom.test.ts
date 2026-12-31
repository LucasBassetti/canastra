import { describe, expect, it } from "vitest";
import { autoZoomSide, type ZoomSituation } from "./autoZoom";

const drewFromStock: ZoomSituation = {
  playing: true,
  taking: false,
  tookPile: false,
  selectedCount: 0,
  selectionPlays: false,
  theyHaveMelds: true,
};
const side = (changes: Partial<ZoomSituation>) => autoZoomSide({ ...drewFromStock, ...changes });

describe("autoZoomSide", () => {
  it("enlarges ours while taking the pile and after it", () => {
    expect(side({ playing: false, taking: true })).toBe("us");
    expect(side({ tookPile: true })).toBe("us");
  });

  it("enlarges ours when the selection is a meld or goes into one", () => {
    expect(side({ selectedCount: 3, selectionPlays: true })).toBe("us");
    expect(side({ selectedCount: 1, selectionPlays: true })).toBe("us");
  });

  it("enlarges theirs for one card that fits none of ours, even after taking the pile", () => {
    expect(side({ selectedCount: 1 })).toBe("them");
    expect(side({ selectedCount: 1, tookPile: true })).toBe("them");
  });

  it("doesn't when they have nothing on the table, or the pile is still being taken", () => {
    expect(side({ selectedCount: 1, theyHaveMelds: false })).toBe("keep");
    expect(side({ selectedCount: 1, playing: false, taking: true })).toBe("keep");
  });

  it("leaves the table alone after a plain draw and with cards that make nothing yet", () => {
    expect(side({})).toBe("keep");
    expect(side({ selectedCount: 2 })).toBe("keep");
  });

  it("puts the table back before drawing", () => {
    expect(side({ playing: false })).toBeNull();
  });
});
