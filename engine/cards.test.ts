import { describe, expect, it } from "vitest";
import { type Card, cardPoints, createDeck, isRed, locksDiscardPile } from "./cards";

const card = (rank: Card["rank"], suit: Card["suit"] = "S"): Card => ({
  id: `${suit ?? "JK"}${rank}a`,
  rank,
  suit: rank === "JOKER" ? null : suit,
});

describe("createDeck", () => {
  const deck = createDeck();

  it("has 106 cards with unique ids", () => {
    expect(deck).toHaveLength(106);
    expect(new Set(deck.map((c) => c.id)).size).toBe(106);
  });

  it("has 2 jokers without suit and 8 twos", () => {
    const jokers = deck.filter((c) => c.rank === "JOKER");
    expect(jokers).toHaveLength(2);
    expect(jokers.every((c) => c.suit === null)).toBe(true);
    expect(deck.filter((c) => c.rank === "2")).toHaveLength(8);
  });

  it("has two copies of each suited card", () => {
    expect(deck.filter((c) => c.rank === "7" && c.suit === "H").map((c) => c.id)).toEqual(["H7a", "H7b"]);
  });
});

describe("cardPoints", () => {
  it.each([
    ["3", 5],
    ["7", 5],
    ["8", 10],
    ["K", 10],
    ["2", 10],
    ["A", 15],
    ["JOKER", 20],
  ] as const)("%s is worth %i", (rank, points) => {
    expect(cardPoints(card(rank))).toBe(points);
  });
});

describe("isRed", () => {
  it("is true for hearts and diamonds only", () => {
    expect(isRed(card("5", "H"))).toBe(true);
    expect(isRed(card("5", "D"))).toBe(true);
    expect(isRed(card("5", "S"))).toBe(false);
    expect(isRed(card("JOKER"))).toBe(false);
  });
});

describe("locksDiscardPile", () => {
  it("is true for twos, jokers and black threes", () => {
    expect(locksDiscardPile(card("2", "H"))).toBe(true);
    expect(locksDiscardPile(card("JOKER"))).toBe(true);
    expect(locksDiscardPile(card("3", "S"))).toBe(true);
    expect(locksDiscardPile(card("3", "C"))).toBe(true);
  });

  it("is false for red threes and other cards", () => {
    expect(locksDiscardPile(card("3", "H"))).toBe(false);
    expect(locksDiscardPile(card("3", "D"))).toBe(false);
    expect(locksDiscardPile(card("4", "S"))).toBe(false);
  });
});
