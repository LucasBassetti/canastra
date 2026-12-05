import { describe, expect, it } from "vitest";
import { createRng, shuffle } from "./rng";

describe("rng", () => {
  it("is deterministic per seed", () => {
    const a = createRng("seed-1");
    const b = createRng("seed-1");
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it("differs across seeds", () => {
    expect(createRng("x")()).not.toBe(createRng("y")());
  });

  it("shuffles without losing items", () => {
    const items = Array.from({ length: 50 }, (_, i) => i);
    const out = shuffle(items, createRng("s"));
    expect(out).not.toEqual(items);
    expect([...out].sort((x, y) => x - y)).toEqual(items);
  });
});
