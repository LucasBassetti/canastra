// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { cardsOf } from "../../../engine/testing";
import { useHandOrder } from "./useHandOrder";

const names = (cards: { id: string }[]) => cards.map((c) => c.id.slice(0, -1)).join(" ");

describe("useHandOrder", () => {
  it("starts sorted by suit and slots new cards into place", () => {
    const used = new Set<string>();
    const start = cardsOf("D5 S9 H3 S2", used);
    const { result, rerender } = renderHook(({ hand }) => useHandOrder(hand, 1), {
      initialProps: { hand: start },
    });
    expect(names(result.current.cards)).toBe("S2 S9 H3 D5");
    rerender({ hand: [...start, ...cardsOf("S5", used)] });
    expect(names(result.current.cards)).toBe("S2 S5 S9 H3 D5");
  });

  it("keeps a dragged order and puts new cards next to their suit", () => {
    const used = new Set<string>();
    const start = cardsOf("D5 S9 H3", used);
    const { result, rerender } = renderHook(({ hand }) => useHandOrder(hand, 1), {
      initialProps: { hand: start },
    });
    act(() => result.current.reorder(["H3a", "D5a", "S9a"]));
    rerender({ hand: [...start, ...cardsOf("H7", used)] });
    expect(names(result.current.cards)).toBe("H3 H7 D5 S9");
  });

  it("goes back to the sorted order on a new round", () => {
    const hand = cardsOf("D5 S9 H3");
    const { result, rerender } = renderHook(({ round }) => useHandOrder(hand, round), {
      initialProps: { round: 1 },
    });
    act(() => result.current.reorder(["D5a", "H3a", "S9a"]));
    expect(names(result.current.cards)).toBe("D5 H3 S9");
    rerender({ round: 2 });
    expect(names(result.current.cards)).toBe("S9 H3 D5");
  });
});
