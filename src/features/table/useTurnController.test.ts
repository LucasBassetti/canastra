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

describe("adjusting a suggested take", () => {
  it("removes a staged meld when it is tapped", async () => {
    const { act } = await import("@testing-library/react");
    const view = projectView(
      setupGame({
        turnSeat: 0,
        hands: { 0: "H4 H5 SJ SQ SK SA D8 D9 D10 C3 C4 C5 S2 D3", 1: "C9" },
        pile: "H6",
        opened: { A: true },
      }),
      0,
    );
    const hook = renderHook(() => useTurnController(view, async () => null));
    act(() => hook.result.current.startTakePile());
    const staged = [...hook.result.current.stagedMeldIds];
    expect(staged.length).toBeGreaterThan(0);
    // With the team already open, the suggestion is just the meld that uses the pile's card.
    expect(staged).toHaveLength(1);
    expect(hook.result.current.can.undo).toBe(true);
    act(() => hook.result.current.pressMeld(staged[0] as string));
    expect(hook.result.current.stagedMeldIds.size).toBe(0);
  });
});
