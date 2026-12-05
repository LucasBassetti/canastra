// Measures when bots discard locking cards (2, joker, black 3). Usage: pnpm tsx sim/discards.ts [games]
import { chooseAction } from "../bot/index";
import { locksDiscardPile } from "../engine/cards";
import { applyAction, createGame } from "../engine/game";
import type { Seat } from "../engine/types";
import { projectView } from "../engine/view";

const games = Number(process.argv[2] ?? 100);
const buckets = { early: { lock: 0, all: 0 }, mid: { lock: 0, all: 0 }, late: { lock: 0, all: 0 } };
const twos = { early: 0, mid: 0, late: 0 };
for (let g = 0; g < games; g++) {
  let state = createGame(`d-${g}`);
  while (state.status !== "gameOver") {
    const seat: Seat = state.status === "roundOver" ? 0 : state.round.turnSeat;
    const action = chooseAction(projectView(state, seat));
    const stock = state.round.stock.length;
    const r = applyAction(state, seat, action);
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    if (action.type === "commitTurn" && action.discard) {
      const card = state.round.hands[seat].find((c) => c.id === action.discard)!;
      const phase = stock > 30 ? "early" : stock > 15 ? "mid" : "late";
      const b = buckets[phase];
      b.all++;
      if (locksDiscardPile(card)) b.lock++;
      if (card.rank === "2") twos[phase]++;
    }
    state = r.state;
  }
}
for (const [k, v] of Object.entries(buckets))
  console.log(`${k}: ${((v.lock / v.all) * 100).toFixed(1)}% of discards lock the pile (${v.all} discards)`);
console.log(`twos discarded per phase: ${JSON.stringify(twos)}`);
