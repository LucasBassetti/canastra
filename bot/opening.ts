import type { Card } from "../engine/cards";
import { cardPoints } from "../engine/cards";
import { arrangeMeld, isDirty } from "../engine/melds";
import type { Play } from "../engine/types";
import { findCleanRuns, findDirtyRun, isWildCard } from "./runs";

const points = (cards: readonly Card[]) => cards.reduce((s, c) => s + cardPoints(c), 0);
const NODE_LIMIT = 20_000;

type Option = { cards: Card[]; points: number; cleanCanasta: boolean };

/** Every meld worth considering from a hand: clean runs, a clean run plus one wild, dirty runs. */
function meldOptions(hand: readonly Card[]): Option[] {
  const options = new Map<string, Option>();
  const add = (cards: Card[]) => {
    const arrangement = arrangeMeld(cards);
    if (!arrangement) return;
    const key = cards
      .map((c) => c.id)
      .sort()
      .join();
    if (options.has(key)) return;
    options.set(key, {
      cards,
      points: points(cards),
      cleanCanasta: cards.length >= 7 && !isDirty(arrangement),
    });
  };

  const cleanRuns = findCleanRuns(hand);
  const wilds = hand.filter(isWildCard);
  for (const run of cleanRuns) {
    add(run);
    for (const wild of wilds) if (!run.includes(wild)) add([...run, wild]);
  }
  const inCleanRuns = new Set(cleanRuns.flat());
  for (const wild of wilds) {
    const fromAll = findDirtyRun(
      hand.filter((c) => c !== wild),
      wild,
    );
    if (fromAll) add(fromAll);
    const fromRest = findDirtyRun(
      hand.filter((c) => c !== wild && !inCleanRuns.has(c)),
      wild,
    );
    if (fromRest) add(fromRest);
  }
  return [...options.values()].sort((a, b) => b.points - a.points);
}

/**
 * Best set of new melds to lay from `hand` alongside a pile take: most points, while leaving
 * at least `keepInHand` cards (unless a clean canasta is laid, which allows going out).
 * Searches combinations instead of laying runs greedily, so it finds openings like a wild added
 * to a hand run, or a run kept short to keep a card.
 */
export function bestOpeningMelds(
  hand: readonly Card[],
  keepInHand: number,
  hasCleanCanasta = false,
): { plays: Play[]; points: number } {
  const options = meldOptions(hand);
  let best: { chosen: Option[]; points: number } = { chosen: [], points: 0 };
  let nodes = 0;

  const search = (from: number, used: Set<Card>, chosen: Option[], total: number, clean: boolean) => {
    if (++nodes > NODE_LIMIT) return;
    const left = hand.length - used.size;
    if ((left >= keepInHand || clean) && total > best.points) best = { chosen: [...chosen], points: total };
    for (let i = from; i < options.length; i++) {
      const option = options[i] as Option;
      if (option.cards.some((c) => used.has(c))) continue;
      for (const c of option.cards) used.add(c);
      chosen.push(option);
      search(i + 1, used, chosen, total + option.points, clean || option.cleanCanasta);
      chosen.pop();
      for (const c of option.cards) used.delete(c);
    }
  };
  search(0, new Set(), [], 0, hasCleanCanasta);

  return {
    plays: best.chosen.map((o) => ({ type: "newMeld", cardIds: o.cards.map((c) => c.id) })),
    points: best.points,
  };
}
