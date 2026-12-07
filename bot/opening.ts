import type { Card } from "../engine/cards";
import { cardPoints } from "../engine/cards";
import { arrangeMeld, isDirty } from "../engine/melds";
import type { Play } from "../engine/types";
import { allDirtyRuns, findCleanRuns, isWildCard } from "./runs";

const points = (cards: readonly Card[]) => cards.reduce((s, c) => s + cardPoints(c), 0);
const NODE_LIMIT = 20_000;

/** 0 clean · 1 dirty with a same-suit 2 (turns clean when the missing card arrives) · 2 dirty. */
type Quality = 0 | 1 | 2;
type Option = { cards: Card[]; points: number; cleanCanasta: boolean; quality: Quality };

/** How much each kind of meld "costs" when choosing how to open: clean ones first. */
const QUALITY_COST: Record<Quality, number> = { 0: 0, 1: 1, 2: 3 };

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
    const wild = arrangement.slots.find((slot) => slot.isWild)?.card;
    const suit = arrangement.slots.find((slot) => !slot.isWild)?.card.suit;
    const quality: Quality = !wild ? 0 : wild.rank === "2" && wild.suit === suit ? 1 : 2;
    options.set(key, {
      cards,
      points: points(cards),
      cleanCanasta: cards.length >= 7 && !isDirty(arrangement),
      quality,
    });
  };

  const cleanRuns = findCleanRuns(hand);
  const wilds = hand.filter(isWildCard);
  for (const run of cleanRuns) {
    add(run);
    for (const wild of wilds) if (!run.includes(wild)) add([...run, wild]);
  }
  for (const wild of wilds) {
    for (const run of allDirtyRuns(
      hand.filter((c) => c !== wild),
      wild,
    )) {
      add(run);
    }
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

  // Cards still reachable from option i onwards, for an upper bound on what a branch can add.
  const reachable: Set<Card>[] = options.map((_, i) => new Set(options.slice(i).flatMap((o) => o.cards)));
  const search = (from: number, used: Set<Card>, chosen: Option[], total: number, clean: boolean) => {
    if (++nodes > NODE_LIMIT) return;
    const reach = reachable[from];
    if (reach) {
      let bound = total;
      for (const c of reach) if (!used.has(c)) bound += cardPoints(c);
      // Even laying every card still in reach couldn't beat the best found.
      if (bound <= best.points) return;
    }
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

/**
 * For a person opening through the pile: the cheapest set of melds that reaches `need` points,
 * preferring clean melds, then dirty ones a same-suit 2 can still clean, then other dirty ones;
 * among equals, fewer cards laid (more left to decide), then more points. Null when no set
 * reaches the minimum while leaving `keepInHand` cards.
 */
export function cleanestOpeningMelds(
  hand: readonly Card[],
  keepInHand: number,
  need: number,
  hasCleanCanasta = false,
): { plays: Play[]; points: number } | null {
  const options = meldOptions(hand);
  type Pick = { chosen: Option[]; points: number; cost: number; cards: number };
  let best: Pick | null = null;
  let nodes = 0;
  const better = (a: Pick, b: Pick | null) =>
    !b ||
    a.cost < b.cost ||
    (a.cost === b.cost && (a.cards < b.cards || (a.cards === b.cards && a.points > b.points)));

  const search = (
    from: number,
    used: Set<Card>,
    chosen: Option[],
    total: number,
    cost: number,
    clean: boolean,
  ) => {
    if (++nodes > NODE_LIMIT) return;
    if (best && cost > best.cost) return;
    const left = hand.length - used.size;
    if (total >= need && (left >= keepInHand || clean)) {
      const pick = { chosen: [...chosen], points: total, cost, cards: used.size };
      if (better(pick, best)) best = pick;
      return; // adding more melds only costs more or lays more cards
    }
    for (let i = from; i < options.length; i++) {
      const option = options[i] as Option;
      if (option.cards.some((c) => used.has(c))) continue;
      for (const c of option.cards) used.add(c);
      chosen.push(option);
      search(
        i + 1,
        used,
        chosen,
        total + option.points,
        cost + QUALITY_COST[option.quality],
        clean || option.cleanCanasta,
      );
      chosen.pop();
      for (const c of option.cards) used.delete(c);
    }
  };
  search(0, new Set(), [], 0, 0, hasCleanCanasta);
  const found = best as Pick | null;
  if (!found) return null;
  return {
    plays: found.chosen.map((o) => ({ type: "newMeld", cardIds: o.cards.map((c) => c.id) })),
    points: found.points,
  };
}
