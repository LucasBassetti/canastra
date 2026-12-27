import { describe, expect, it } from "vitest";
import { BOT_NAMES, drawBotNames, namesAfterJoin } from "./botNames";

const person = (name: string) => ({ isBot: false, name });
const bot = { isBot: true, name: null };

describe("bot names", () => {
  it("gives every bot a different name from the list", () => {
    for (let i = 0; i < 50; i++) {
      const names = drawBotNames([person("Lucas"), bot, bot, bot]);
      expect(names[0]).toBeNull();
      const bots = names.slice(1) as string[];
      expect(new Set(bots).size).toBe(3);
      for (const n of bots) expect(BOT_NAMES).toContain(n);
    }
  });

  it("never uses a name a person at the table has (case and accents ignored)", () => {
    for (let i = 0; i < 50; i++) {
      const names = drawBotNames([person("nete"), bot, person("Márcia"), bot]);
      expect(names).not.toContain("Nete");
      expect(names).not.toContain("Marcia");
    }
  });

  it("draws again for each game", () => {
    const draws = new Set(Array.from({ length: 30 }, () => drawBotNames([person("Lucas"), bot]).join()));
    expect(draws.size).toBeGreaterThan(1);
  });

  it("renames a bot that shares the name of someone who joins mid-game", () => {
    const after = namesAfterJoin([null, "Maria", "Nete", "Ramon"], 1, "Nete");
    expect(after[1]).toBeNull();
    expect(after[2]).not.toBe("Nete");
    expect(["Maria", "Marcia", "Stela", "Marcos", "Izaura"]).toContain(after[2]);
    expect(after[3]).toBe("Ramon");
  });
});
