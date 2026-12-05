import type { Card } from "../engine/cards";
import { cardPoints, locksDiscardPile } from "../engine/cards";
import { arrangeMeld, isCleanCanasta, isDirty, type Meld } from "../engine/melds";
import { type PlayContext, resolveTakeDiscardPile, resolveTurnEnd } from "../engine/plays";
import { hasCleanCanasta } from "../engine/scoring";
import { type Action, nextSeat, otherTeam, type Play, teamOf } from "../engine/types";
import type { PlayerView } from "../engine/view";
import { chooseDiscard } from "./discard";
import { findCleanRuns, findDirtyRun, isWildCard, naturalExtensions, positionsOf } from "./runs";

const LATE_GAME_STOCK = 15;
const without = (cards: readonly Card[], used: readonly Card[]) => cards.filter((c) => !used.includes(c));
const points = (cards: readonly Card[]) => cards.reduce((s, c) => s + cardPoints(c), 0);
const playCards = (plays: readonly Play[], hand: readonly Card[]) =>
  plays.flatMap((p) => p.cardIds).map((id) => hand.find((c) => c.id === id) as Card);

function context(view: PlayerView, hand: readonly Card[] = view.hand): PlayContext {
  let n = 0;
  return {
    hand,
    melds: view.melds[view.team],
    opened: view.opened[view.team],
    openingMinimum: view.openingMinimum[view.team],
    newMeldId: () => `plan${n++}`,
  };
}

/** Rule-based bot: picks one legal action for the seat whose view it is. Pure and deterministic. */
export function chooseAction(view: PlayerView): Action {
  if (view.status === "roundOver") return { type: "startNextRound" };
  if (view.turn.seat !== view.seat) throw new Error("Not this bot's turn");
  if (view.turn.phase === "draw") return chooseDraw(view);
  if (view.turn.canRedraw && shouldRedraw(view)) return { type: "redrawFirstCard" };
  return chooseCommit(view);
}

function shouldRedraw(view: PlayerView): boolean {
  const drawn = view.hand.find((c) => c.id === view.turn.drawnCardId);
  if (!drawn || isWildCard(drawn)) return false;
  return !view.hand.some(
    (c) =>
      c !== drawn &&
      c.suit === drawn.suit &&
      positionsOf(c).some((p) => positionsOf(drawn).some((q) => Math.abs(p - q) <= 2)),
  );
}

// ---------------------------------------------------------------- draw phase

function chooseDraw(view: PlayerView): Action {
  const top = view.discardPile.at(-1);
  if (!top || locksDiscardPile(top)) return { type: "drawFromStock" };
  const plays = planTake(view, top);
  return plays ? { type: "takeDiscardPile", plays } : { type: "drawFromStock" };
}

function planTake(view: PlayerView, top: Card): Play[] | null {
  const ctx = context(view);
  const opened = ctx.opened;
  const candidates: Play[][] = [];

  if (opened) {
    for (const meld of ctx.melds) {
      if (isDirty(meld) || meld.suit !== top.suit) continue;
      const arrangement = arrangeMeld([...meld.slots.map((s) => s.card), top]);
      if (arrangement && !isDirty(arrangement)) {
        candidates.push([{ type: "extendMeld", meldId: meld.id, cardIds: [top.id] }]);
      }
    }
  }

  const withTop = findCleanRuns([...view.hand, top]).find((run) => run.includes(top));
  if (withTop) {
    const first: Play = { type: "newMeld", cardIds: withTop.map((c) => c.id) };
    if (opened) candidates.push([first]);
    else {
      // Opening through the pile: add every other meld the hand can make.
      const rest = without(view.hand, withTop);
      const extra = planNewMelds(rest, true);
      candidates.push([first, ...extra.plays]);
    }
  }

  for (const plays of candidates) {
    if (resolveTakeDiscardPile(ctx, view.discardPile, plays).ok) return plays;
  }
  return null;
}

// ---------------------------------------------------------------- play phase

function planNewMelds(hand: readonly Card[], allowWilds: boolean) {
  const plays: Play[] = [];
  let remaining = [...hand];
  for (const run of findCleanRuns(remaining)) {
    plays.push({ type: "newMeld", cardIds: run.map((c) => c.id) });
    remaining = without(remaining, run);
  }
  if (allowWilds) {
    for (const wild of remaining.filter(isWildCard)) {
      const run = findDirtyRun(
        remaining.filter((c) => !isWildCard(c)),
        wild,
      );
      if (!run) continue;
      plays.push({ type: "newMeld", cardIds: run.map((c) => c.id) });
      remaining = without(remaining, run);
    }
  }
  return { plays, remaining };
}

function chooseCommit(view: PlayerView): Action {
  const team = view.team;
  const ctx = context(view);
  const lateGame = view.stockCount <= LATE_GAME_STOCK;
  const teamHasClean = hasCleanCanasta(ctx.melds);

  let plays: Play[] = [];
  let remaining = [...view.hand];

  if (ctx.opened) {
    // 1. Extend our melds with natural cards.
    for (const meld of ctx.melds) {
      const ext = naturalExtensions(meld, remaining);
      if (ext.length === 0) continue;
      plays.push({ type: "extendMeld", meldId: meld.id, cardIds: ext.map((c) => c.id) });
      remaining = without(remaining, ext);
    }
    // 2. A wild that turns a 6-card clean meld into a dirty canasta, once a clean one is safe.
    if (teamHasClean || lateGame) {
      for (const meld of ctx.melds) {
        const wild = remaining.find(isWildCard);
        if (!wild || isDirty(meld)) continue;
        const extended = plays
          .filter((p) => p.type === "extendMeld" && p.meldId === meld.id)
          .flatMap((p) => p.cardIds).length;
        if (meld.slots.length + extended !== 6) continue;
        plays.push({ type: "extendMeld", meldId: meld.id, cardIds: [wild.id] });
        remaining = without(remaining, [wild]);
      }
    }
  }

  // 3. New melds: clean runs always. Wilds stay in hand (they block clean canastas) unless
  //    they are needed to open, it's late in the round, or they let us go out.
  const needsOpening = !ctx.opened;
  const fresh = planNewMelds(remaining, false);
  plays.push(...fresh.plays);
  remaining = fresh.remaining;

  const addDirtyRun = () => {
    const wild = remaining.find(isWildCard);
    if (!wild) return false;
    const run = findDirtyRun(
      remaining.filter((c) => !isWildCard(c)),
      wild,
    );
    if (!run) return false;
    plays.push({ type: "newMeld", cardIds: run.map((c) => c.id) });
    remaining = without(remaining, run);
    return true;
  };
  if (needsOpening) {
    while (points(playCards(plays, view.hand)) < ctx.openingMinimum && addDirtyRun()) {}
  } else if (lateGame) {
    while (addDirtyRun()) {}
  } else if (teamHasClean) {
    // The clean canasta is secured: wilds now only cost points if caught in hand.
    while (addDirtyRun()) {}
  }

  if (needsOpening && points(playCards(plays, view.hand)) < ctx.openingMinimum) {
    plays = [];
    remaining = [...view.hand];
  }

  // 4. Never strand an empty hand without a clean canasta; go out when we can.
  const canGoOutWith = (ps: Play[]) => {
    const r = resolveTurnEnd(context(view), ps, null);
    return r.ok;
  };
  if (remaining.length === 0 && canGoOutWith(plays)) {
    return { type: "commitTurn", plays, discard: null };
  }
  const afterPlaysHasClean = (() => {
    const r = resolveTurnEnd(context(view), plays, remaining[0]?.id ?? null);
    return r.ok ? hasCleanCanasta(r.value.melds) : false;
  })();
  if (remaining.length === 1 && afterPlaysHasClean) {
    return { type: "commitTurn", plays, discard: (remaining[0] as Card).id };
  }
  while (remaining.length < 2 && plays.length > 0) {
    const dropped = plays.pop() as Play;
    remaining.push(...playCards([dropped], view.hand));
  }
  if (needsOpening && plays.length > 0 && points(playCards(plays, view.hand)) < ctx.openingMinimum) {
    plays = [];
    remaining = [...view.hand];
  }

  // 5. Discard.
  const opponents = otherTeam(team);
  const next = nextSeat(view.seat);
  const discard = chooseDiscard({
    hand: remaining,
    ownMelds: ctx.melds,
    opponentMelds: view.melds[opponents],
    nextPlayerDiscards: view.log.flatMap((e) => (e.type === "discarded" && e.seat === next ? [e.card] : [])),
    pileSize: view.discardPile.length + 1,
    nextPlayerTeamOpened: view.opened[teamOf(next)],
  });

  const action: Action = { type: "commitTurn", plays, discard: discard.id };
  if (resolveTurnEnd(context(view), plays, discard.id).ok) return action;
  return fallbackCommit(view);
}

/** Always-legal fallback: no plays, discard the least useful card. */
function fallbackCommit(view: PlayerView): Action {
  const discard = chooseDiscard({
    hand: view.hand,
    ownMelds: view.melds[view.team],
    opponentMelds: view.melds[otherTeam(view.team)],
    nextPlayerDiscards: [],
    pileSize: view.discardPile.length + 1,
    nextPlayerTeamOpened: true,
  });
  return { type: "commitTurn", plays: [], discard: discard.id };
}

export const _internal = { planTake, planNewMelds, isCleanCanasta } satisfies Record<string, unknown>;
export type { Meld };
