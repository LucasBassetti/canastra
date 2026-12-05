// Bot-vs-bot tournament. Usage: pnpm sim [games]
import { baselineAction } from "../bot/baseline";
import { chooseAction } from "../bot/index";
import { type Policy, playGame } from "./simulate";

const games = Number(process.argv[2] ?? 200);

function tournament(name: string, a: Policy, b: Policy) {
  let winsA = 0;
  let rounds = 0;
  let actions = 0;
  const start = performance.now();
  for (let i = 0; i < games; i++) {
    const swap = i % 2 === 1;
    const result = swap ? playGame(`${name}-${i}`, [b, a, b, a]) : playGame(`${name}-${i}`, [a, b, a, b]);
    if (result.winner === (swap ? "B" : "A")) winsA++;
    rounds += result.rounds;
    actions += result.actions;
  }
  const ms = performance.now() - start;
  console.log(
    `${name}: first policy wins ${((winsA / games) * 100).toFixed(1)}% · ` +
      `${(rounds / games).toFixed(1)} rounds/game · ` +
      `${((ms / actions) * 1000).toFixed(0)}µs/action`,
  );
}

tournament("bot-vs-baseline", chooseAction, baselineAction);
tournament("bot-vs-bot", chooseAction, chooseAction);
