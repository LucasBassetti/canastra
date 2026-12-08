import { describe, expect, it } from "vitest";
import { moveGroup } from "./TableScreen";

describe("moveGroup", () => {
  const ids = ["a", "b", "c", "d", "e", "f"];

  it("moves selected cards together after a card to their right, keeping their order", () => {
    expect(moveGroup(ids, ["b", "d"], "b", "e")).toEqual(["a", "c", "e", "b", "d", "f"]);
  });

  it("moves them before a card to their left", () => {
    expect(moveGroup(ids, ["d", "f"], "f", "b")).toEqual(["a", "d", "f", "b", "c", "e"]);
  });

  it("does nothing when dropped on one of the moving cards", () => {
    expect(moveGroup(ids, ["b", "c"], "b", "c")).toEqual(ids);
  });
});
