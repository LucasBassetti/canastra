import { describe, expect, it } from "vitest";
import { playGame } from "../sim/simulate";
import { baselineAction } from "./baseline";
import { chooseAction } from "./index";

// Full-game simulations are CPU-bound; give them room on slow CI machines.
const SIMULATION_TIMEOUT_MS = 60_000;

describe("bot", () => {
  it(
    "plays complete games with only legal actions and conserved cards",
    () => {
      for (let i = 0; i < 20; i++) {
        const result = playGame(`legal-${i}`, [chooseAction, chooseAction, chooseAction, chooseAction]);
        expect(result.rejected).toBe(0);
        expect(result.winner).not.toBeNull();
      }
    },
    SIMULATION_TIMEOUT_MS,
  );

  it(
    "beats the baseline bot most of the time",
    () => {
      let wins = 0;
      const games = 40;
      for (let i = 0; i < games; i++) {
        // Alternate seats so neither side always starts.
        const smartIsA = i % 2 === 0;
        const policies = smartIsA
          ? ([chooseAction, baselineAction, chooseAction, baselineAction] as const)
          : ([baselineAction, chooseAction, baselineAction, chooseAction] as const);
        const result = playGame(`vs-${i}`, [...policies]);
        if (result.winner === (smartIsA ? "A" : "B")) wins++;
      }
      expect(wins / games).toBeGreaterThan(0.75);
    },
    SIMULATION_TIMEOUT_MS,
  );
});
