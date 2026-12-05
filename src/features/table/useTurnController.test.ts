// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { setupGame } from "../../../engine/testing";
import { projectView } from "../../../engine/view";
import { useTurnController } from "./useTurnController";

const controllerFor = (s: Parameters<typeof setupGame>[0]) =>
  renderHook(() => useTurnController(projectView(setupGame({ turnSeat: 0, ...s }), 0), async () => null))
    .result.current;

describe("taking the discard pile from the table", () => {
  it("is allowed when the top card fits", () => {
    const c = controllerFor({ hands: { 0: "H4 H5 C9 D4" }, pile: "H6", opened: { A: true } });
    expect(c.can.takePile).toBe(true);
  });

  it("is not allowed when the top card fits nothing", () => {
    const c = controllerFor({ hands: { 0: "H4 H5 C9 D4" }, pile: "SK", opened: { A: true } });
    expect(c.takeAnalysis.kind).toBe("noFit");
    expect(c.can.takePile).toBe(false);
  });

  it("is not allowed when it fits but the opening minimum can't be reached", () => {
    const c = controllerFor({ hands: { 0: "H4 H5 C9 D4" }, pile: "H6" });
    expect(c.takeAnalysis.kind).toBe("needsPoints");
    expect(c.can.takePile).toBe(false);
  });
});
