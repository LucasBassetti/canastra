import type { Card } from "../engine/cards";
import { cardPoints } from "../engine/cards";
import { arrangeMeld, isDirty } from "../engine/melds";
import type { Play } from "../engine/types";
import { allDirtyRuns, cleanRunWindows, findCleanRuns, isWildCard } from "./runs";

/** 0 clean · 1 dirty with a same-suit 2 (turns clean when the missing card arrives) · 2 dirty. */
type Quality = 0 | 1 | 2;
type Option = { cards: Card[]; cleanCanasta: boolean; quality: Quality };

/** How much each kind of meld "costs" when choosing how to open: clean ones first. */
const QUALITY_COST: Record<Quality, number> = { 0: 0, 1: 1, 2: 3 };

/** The two copies of a card are the same for planning. */
const kindOf = (card: Card) => (card.rank === "JOKER" ? "JK" : `${card.suit}${card.rank}`);
const points = (cards: readonly Card[]) => cards.reduce((s, c) => s + cardPoints(c), 0);

function toOption(cards: Card[]): Option | null {
  const arrangement = arrangeMeld(cards);
  if (!arrangement) return null;
  const wild = arrangement.slots.find((slot) => slot.isWild)?.card;
  const quality: Quality = !wild ? 0 : wild.rank === "2" && wild.suit === arrangement.suit ? 1 : 2;
  return { cards, cleanCanasta: cards.length >= 7 && !isDirty(arrangement), quality };
}

/**
 * Melds to consider from a hand: clean runs, a clean run plus one wild, dirty runs. With
 * `split`, also the ones that leave out cards of a clean run, to use them in another meld.
 */
function meldOptions(hand: readonly Card[], split: boolean): Option[] {
  const options = new Map<string, Option>();
  const add = (cards: Card[]) => {
    const key = cards.map(kindOf).sort().join();
    if (options.has(key)) return;
    const option = toOption(cards);
    if (option) options.set(key, option);
  };
  const wilds = hand.filter(isWildCard);
  for (const run of findCleanRuns(hand)) {
    add(run);
    for (const wild of wilds) if (!run.includes(wild)) add([...run, wild]);
  }
  if (split)
    for (const run of cleanRunWindows(hand)) {
      add(run);
      // A wild standing in for a middle card, which is then free for another meld.
      for (const wild of wilds)
        if (!run.includes(wild))
          for (const card of run.slice(1, -1)) add([...run.filter((c) => c !== card), wild]);
    }
  for (const wild of wilds) {
    for (const run of allDirtyRuns(
      hand.filter((c) => c !== wild),
      wild,
    )) {
      add(run);
    }
  }
  return [...options.values()].sort((a, b) => points(b.cards) - points(a.cards));
}

type Plan = { chosen: Card[][]; used: number; points: number; cost: number; clean: boolean };

/**
 * Every set of cards that separate melds can use, with the cheapest way to lay each one. The
 * number of sets stays small because a hand that hasn't opened has at most 16 cards, so nothing
 * is cut short. `start` is laid first (the meld with the pile's top card). `done` stops a plan
 * from growing.
 */
function explore(
  cards: readonly Card[],
  options: Option[],
  start: Option | null,
  done: (p: Plan) => boolean,
) {
  const bits = new Map<string, number[]>();
  cards.forEach((card, i) => {
    const kind = kindOf(card);
    bits.set(kind, [...(bits.get(kind) ?? []), i]);
  });
  const kinds = new Map(options.map((o) => [o, o.cards.map(kindOf)]));
  /** Lays a meld with the first free copy of each card, or null when one is missing. */
  const lay = (plan: Plan, option: Option): Plan | null => {
    let used = plan.used;
    const meld: Card[] = [];
    for (const kind of kinds.get(option) ?? option.cards.map(kindOf)) {
      const bit = bits.get(kind)?.find((b) => !(used & (1 << b)));
      if (bit === undefined) return null;
      used |= 1 << bit;
      meld.push(cards[bit] as Card);
    }
    return {
      chosen: [...plan.chosen, meld],
      used,
      points: plan.points + points(meld),
      cost: plan.cost + QUALITY_COST[option.quality],
      clean: plan.clean || option.cleanCanasta,
    };
  };

  const empty: Plan = { chosen: [], used: 0, points: 0, cost: 0, clean: false };
  const first = start ? lay(empty, start) : empty;
  const found = new Map<number, Plan>();
  const queue: Plan[] = [];
  const reach = (plan: Plan) => {
    const key = plan.used * 2 + Number(plan.clean);
    const known = found.get(key);
    if (known && known.cost <= plan.cost) return;
    found.set(key, plan);
    if (!done(plan)) queue.push(plan);
  };
  if (first) reach(first);
  // In the order found: among equal plans, callers get the one with the options listed first.
  for (const plan of queue) {
    for (const option of options) {
      const next = lay(plan, option);
      if (next) reach(next);
    }
  }
  return [...found.values()];
}

const size = (plan: Plan) => plan.chosen.reduce((n, meld) => n + meld.length, 0);
const toPlays = (plan: Plan): Play[] =>
  plan.chosen.map((meld) => ({ type: "newMeld", cardIds: meld.map((c) => c.id) }));

/** Clean melds the pile's top card can make with the hand, the one the hand favours first. */
function topMelds(hand: readonly Card[], top: Card): Option[] {
  const all = [top, ...hand];
  const longest = findCleanRuns(all).filter((run) => run.includes(top));
  const others = cleanRunWindows(all)
    .filter((run) => run.includes(top))
    .sort((a, b) => b.length - a.length);
  const seen = new Set<string>();
  return [...longest, ...others].flatMap((run) => {
    const key = run.map(kindOf).join();
    const option = seen.has(key) ? null : toOption(run);
    seen.add(key);
    return option ? [option] : [];
  });
}

type Opening = {
  hand: readonly Card[];
  /** Cards that must stay in hand, unless a clean canasta is laid (which allows going out). */
  keepInHand: number;
  /** Opening through the pile: its top card goes into the first meld, a clean one. */
  top?: Card;
};

/**
 * The most points this hand can open with, laying any number of melds. 0 when it makes no meld,
 * or when the pile's top card doesn't fit.
 */
export function mostOpeningPoints({ hand, keepInHand, top }: Opening): number {
  const cards = top ? [top, ...hand] : hand;
  const options = meldOptions(hand, true);
  const keeps = (p: Plan) => cards.length - size(p) >= keepInHand || p.clean;
  let most = 0;
  for (const start of top ? topMelds(hand, top) : [null])
    for (const plan of explore(cards, options, start, () => false))
      if (plan.points > most && keeps(plan)) most = plan.points;
  return most;
}

/**
 * Melds that reach `need` points: clean ones first, then dirty ones a same-suit 2 can still
 * clean, then other dirty ones; among equals, fewer cards laid (more left to decide), then more
 * points. Clean runs are laid whole, and split only when nothing else reaches the minimum. Null
 * when no set of melds does.
 */
export function cleanestOpening({ hand, keepInHand, top, need }: Opening & { need: number }): Play[] | null {
  const cards = top ? [top, ...hand] : hand;
  const enough = (p: Plan) => p.points >= need && (cards.length - size(p) >= keepInHand || p.clean);
  const starts = top ? topMelds(hand, top) : [null];
  for (const split of [false, true]) {
    const options = meldOptions(hand, split);
    for (const start of split ? starts : starts.slice(0, 1)) {
      const [best] = explore(cards, options, start, enough)
        .filter(enough)
        .sort((a, b) => a.cost - b.cost || size(a) - size(b) || b.points - a.points);
      if (best) return toPlays(best);
    }
  }
  return null;
}
