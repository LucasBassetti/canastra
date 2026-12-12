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

  it("after a drag, a batch of new cards (the discard pile) lands in rank order within each suit", () => {
    const used = new Set<string>();
    const start = cardsOf("S3 S9 H5", used);
    const { result, rerender } = renderHook(({ hand }) => useHandOrder(hand, 1), {
      initialProps: { hand: start },
    });
    act(() => result.current.reorder(["H5a", "S3a", "S9a"]));
    rerender({ hand: [...start, ...cardsOf("S7 HK S5 H2", used)] });
    expect(names(result.current.cards)).toBe("H2 H5 HK S3 S5 S7 S9");
  });

  it("an Ace that joins a King lands after it, even in a dragged hand", () => {
    const used = new Set<string>();
    const start = cardsOf("HQ HK D4", used);
    const { result, rerender } = renderHook(({ hand }) => useHandOrder(hand, 1), {
      initialProps: { hand: start },
    });
    act(() => result.current.reorder(["D4a", "HQa", "HKa"]));
    rerender({ hand: [...start, ...cardsOf("HA", used)] });
    expect(names(result.current.cards)).toBe("D4 HQ HK HA");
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
