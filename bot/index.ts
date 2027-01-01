import type { Card } from "../engine/cards";
import { cardPoints, locksDiscardPile } from "../engine/cards";
import { arrangeMeld, isCleanCanasta, isDirty, type Meld, meldPoints } from "../engine/melds";
import {
  keepsACleanMeld,
  type PlayContext,
  resolvePlays,
  resolveTakeDiscardPile,
  resolveTurnEnd,
} from "../engine/plays";
import { hasCleanCanasta } from "../engine/scoring";
import {
  type Action,
  GO_OUT_BONUS,
  nextSeat,
  otherTeam,
  type Play,
  teamOf,
  WINNING_SCORE,
} from "../engine/types";
import type { PlayerView } from "../engine/view";
import { chooseDiscard } from "./discard";
import { takeRisk } from "./knowledge";
import { cleanestOpening } from "./opening";
import {
  cardsToClean,
  cleanRunWindows,
  findCleanRuns,
  findDirtyRun,
  isWildCard,
  naturalExtensions,
  positionsOf,
} from "./runs";

const LATE_GAME_STOCK = 15;
/** From this many cards (counting the discard), a black 3 in hand goes on the pile to lock it. */
export const LOCK_PILE_AT = 8;
/**
 * How much a wild is worth keeping late in the round (discard.ts keeps it at 200 before that):
 * few turns are left to use it, and discarding it locks the pile.
 */
const LATE_WILD_KEEP = 60;
/** Only this close to the end of the stock do spare wilds go into dirty melds and canastas. */
const LATE_DIRTY_STOCK = 8;
/** With this many cards or fewer, a player is close to going out. */
const FEW_CARDS = 3;
const CANASTA_SIZE = 7;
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
    pileMeldId: view.turn.pileMeldId,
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

/**
 * Opening the team through a tiny pile wastes the opening: the cards it brings are few.
 * Before opening, wait for the pile to grow, unless waiting got risky.
 */
export const MIN_PILE_TO_OPEN = 6;
/** Below this many cards, a pile that only feeds a finished clean canasta is left alone. */
const SMALL_PILE = 4;

function chooseDraw(view: PlayerView): Action {
  const top = view.discardPile.at(-1);
  // Stock empty: take the pile if it works, otherwise end the round (REGRAS §8.2).
  if (view.stockCount === 0) {
    const plays = top && !locksDiscardPile(top) ? planTake(view, top) : null;
    return plays ? { type: "takeDiscardPile", plays } : { type: "endRound" };
  }
  if (!top || locksDiscardPile(top)) return { type: "drawFromStock" };
  const opened = view.opened[view.team];
  const hurry = view.stockCount <= LATE_GAME_STOCK || hasCleanCanasta(view.melds[otherTeam(view.team)]);
  if (!opened && !hurry && view.discardPile.length < MIN_PILE_TO_OPEN) return { type: "drawFromStock" };
  const plays = planTake(view, top);
  if (!plays) return { type: "drawFromStock" };
  if (setsBackFirstCanasta(view, plays)) return { type: "drawFromStock" };
  // A small pile whose top only grows a finished clean canasta isn't worth it: the canasta
  // gains a card and the hand a few more to get rid of. Draw instead, unless time is short.
  if (!hurry && view.discardPile.length < SMALL_PILE && onlyGrowsCanasta(view, plays)) {
    return { type: "drawFromStock" };
  }
  return { type: "takeDiscardPile", plays };
}

/**
 * The longest clean meld within reach, up to a canasta: a clean meld on the table plus what the
 * hand adds to it, or a run still in hand.
 */
function longestClean(melds: readonly Meld[], hand: readonly Card[]): number {
  const onTable = melds.filter((m) => !isDirty(m)).map((m) => cleanReach(m, hand));
  const inHand = findCleanRuns(hand).map((run) => run.length);
  return Math.min(CANASTA_SIZE, Math.max(0, ...onTable, ...inHand));
}

const cleanReach = (meld: Meld, hand: readonly Card[]) =>
  isDirty(meld) ? 0 : meld.slots.length + naturalExtensions(meld, hand).length;

/**
 * The round scores −250 without a clean canasta, so the first one comes before any pile: true
 * when the team can complete it this turn by drawing, and taking the pile would use up the cards
 * it needs (5-6-7♥ laid with the pile's 6♥ instead of completing A-4♥).
 */
function setsBackFirstCanasta(view: PlayerView, plays: Play[]): boolean {
  const ctx = context(view);
  if (!ctx.opened || hasCleanCanasta(ctx.melds)) return false;
  if (longestClean(ctx.melds, view.hand) < CANASTA_SIZE) return false;
  const after = resolveTakeDiscardPile(ctx, view.discardPile, plays);
  return after.ok && longestClean(after.value.melds, after.value.hand) < CANASTA_SIZE;
}

/** Hand cards a pile take must leave so the turn can still end with a discard and a card kept. */
export const keepAfterTake = (view: PlayerView) => Math.max(0, 2 - (view.discardPile.length - 1));

export function planTake(view: PlayerView, top: Card): Play[] | null {
  const ctx = context(view);
  const opened = ctx.opened;
  const candidates: Play[][] = [];

  // After opening, best uses of the top card first: a clean meld still short of a canasta,
  // then a new meld, and only then growing a finished clean canasta (little gain, see chooseDraw).
  const ontoCanasta: Play[][] = [];
  if (opened) {
    for (const meld of ctx.melds) {
      // The top card has to fit the meld's end on its own (REGRAS §6.2).
      if (isDirty(meld) || meld.suit !== top.suit) continue;
      const arrangement = arrangeMeld([...meld.slots.map((s) => s.card), top]);
      if (!arrangement || isDirty(arrangement)) continue;
      const play: Play[] = [{ type: "extendMeld", meldId: meld.id, cardIds: [top.id] }];
      (isCleanCanasta(meld) ? ontoCanasta : candidates).push(play);
    }
  }

  if (opened) {
    // The longest run with the top card, or a shorter one when that leaves too few cards in hand.
    const all = [top, ...view.hand];
    const longest = findCleanRuns(all).filter((run) => run.includes(top));
    const shorter = cleanRunWindows(all)
      .filter((run) => run.includes(top))
      .sort((x, y) => y.length - x.length);
    for (const run of [...longest, ...shorter])
      candidates.push([{ type: "newMeld", cardIds: run.map((c) => c.id) }]);
  } else {
    // Opening through the pile: clean melds first, and only what reaches the minimum. Wilds and
    // spare runs stay in hand for clean canastas later.
    const plays = cleanestOpening({
      hand: view.hand,
      keepInHand: keepAfterTake(view),
      top,
      need: ctx.openingMinimum,
    });
    if (plays) candidates.push(plays);
  }

  candidates.push(...ontoCanasta);
  // Without a clean canasta, the take that leaves the team closest to one; otherwise the first.
  const teamHasClean = hasCleanCanasta(ctx.melds);
  let best: Play[] | null = null;
  let bestLength = -1;
  for (const plays of candidates) {
    const after = resolveTakeDiscardPile(ctx, view.discardPile, plays);
    if (!after.ok) continue;
    if (teamHasClean) return plays;
    const length = longestClean(after.value.melds, after.value.hand);
    if (length <= bestLength) continue;
    best = plays;
    bestLength = length;
  }
  return best;
}

/** Whether a take only grows a finished clean canasta with the pile's top card. */
function onlyGrowsCanasta(view: PlayerView, plays: Play[]): boolean {
  const melds = view.melds[view.team];
  return (
    plays.length === 1 &&
    plays[0]?.type === "extendMeld" &&
    melds.some((m) => m.id === (plays[0] as { meldId: string }).meldId && isCleanCanasta(m))
  );
}

// ---------------------------------------------------------------- play phase

export function planNewMelds(hand: readonly Card[], allowWilds: boolean) {
  const plays: Play[] = [];
  let remaining = [...hand];
  for (const run of findCleanRuns(remaining)) {
    plays.push({ type: "newMeld", cardIds: run.map((c) => c.id) });
    remaining = without(remaining, run);
  }
  if (allowWilds) {
    for (const wild of remaining.filter(isWildCard)) {
      // An earlier run may have used this 2 as a natural card.
      if (!remaining.includes(wild)) continue;
      const run = findDirtyRun(
        remaining.filter((c) => c !== wild),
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
  // Taking the pile used up the whole hand (only legal with a clean canasta): all that's left is going out.
  if (view.hand.length === 0) return { type: "commitTurn", plays: [], discard: null };
  const team = view.team;
  const ctx = context(view);
  const lateGame = view.stockCount <= LATE_GAME_STOCK;
  const teamHasClean = hasCleanCanasta(ctx.melds);

  let plays: Play[] = [];
  let remaining = [...view.hand];

  // Cards that would only grow a finished clean canasta. Growing it adds little; kept in hand
  // they can start a separate meld and a second clean canasta (+500).
  const heldForCanasta: Array<{ meldId: string; cards: Card[] }> = [];

  // The stock is about to run out and the round scores −250 without a clean canasta, whatever
  // is on the table: cards on dirty melds gain nothing, and a 2 is worth more locking the pile.
  const savingLocks = !teamHasClean && lateGame;

  // A wild turns a 6-card clean meld into a dirty canasta, but ends its chance of becoming a
  // clean one. Only with a clean canasta on the table: without one the round scores -250 anyway.
  const dirtySixes = () => {
    for (const meld of ctx.melds) {
      const wild = remaining.find(isWildCard);
      // The meld that took the pile's top card can't get a wild until our next turn.
      if (!wild || isDirty(meld) || meld.id === view.turn.pileMeldId) continue;
      const extended = plays
        .filter((p) => p.type === "extendMeld" && p.meldId === meld.id)
        .flatMap((p) => p.cardIds).length;
      if (meld.slots.length + extended !== CANASTA_SIZE - 1) continue;
      plays.push({ type: "extendMeld", meldId: meld.id, cardIds: [wild.id] });
      remaining = without(remaining, [wild]);
    }
  };

  if (ctx.opened) {
    // 1. Extend our melds with natural cards. Without a clean canasta, the meld closest to one
    //    goes first, so it gets the cards that fit two melds.
    const melds = teamHasClean
      ? ctx.melds
      : [...ctx.melds].sort((a, b) => cleanReach(b, view.hand) - cleanReach(a, view.hand));
    for (const meld of melds) {
      let ext = naturalExtensions(meld, remaining);
      // A dirty meld whose 2 can still go home and clean it: don't add cards that push that
      // further away (2♣ 4-7♣ plus a 9♣ pins the 2♣ in the 8♣'s spot), unless the round is ending.
      const base = meld.slots.map((s) => s.card);
      const toClean = cardsToClean(base, meld.suit);
      if (toClean !== null && !lateGame) {
        const kept: Card[] = [];
        for (const card of [...ext].sort((a, b) => positionsOf(a)[0]! - positionsOf(b)[0]!)) {
          const arranged = arrangeMeld([...base, ...kept, card]);
          // Clean with this card: the 2 is in its own spot, so there is nothing to protect.
          if (arranged && !isDirty(arranged)) {
            kept.push(card);
            continue;
          }
          const after = cardsToClean([...base, ...kept, card], meld.suit);
          if (after !== null && after <= toClean) kept.push(card);
        }
        ext = ext.filter((c) => kept.includes(c));
      }
      if (savingLocks) ext = isDirty(meld) && toClean === null ? [] : withoutTwos(meld, ext);
      if (ext.length === 0) continue;
      if (isCleanCanasta(meld) && !lateGame) {
        heldForCanasta.push({ meldId: meld.id, cards: ext });
        continue;
      }
      // A clean meld stops at 7 (the canasta): extra cards stay in hand to start another
      // meld and maybe a second clean canasta. Each prefix of `ext` is a valid extension.
      const cap = Math.max(0, CANASTA_SIZE - meld.slots.length);
      // Only worth holding when at least two cards are left over: a lone card rarely starts a meld.
      const room = !isDirty(meld) && !lateGame && ext.length - cap >= 2 ? cap : ext.length;
      const now = ext.slice(0, room);
      const later = ext.slice(room);
      if (later.length > 0) heldForCanasta.push({ meldId: meld.id, cards: later });
      if (now.length === 0) continue;
      plays.push({ type: "extendMeld", meldId: meld.id, cardIds: now.map((c) => c.id) });
      remaining = without(remaining, now);
    }
    // 2. Wilds on 6-card clean melds, when there is no time left to wait for a natural card.
    const noTimeLeft = view.stockCount <= LATE_DIRTY_STOCK || (lateGame && someoneMayGoOut(view));
    if (teamHasClean && noTimeLeft) dirtySixes();
  }

  // 3. New melds: clean runs always. Wilds stay in hand (they block clean canastas) unless
  //    they are needed to open, it's late in the round, or they let us go out.
  //    Before the team opens, keep the melds hidden and wait to open by taking the discard
  //    pile (it brings many cards); open from hand only when waiting got risky.
  const needsOpening = !ctx.opened;
  const opponentsCanGoOut = hasCleanCanasta(view.melds[otherTeam(team)]);
  // Going out ends the round. Worth it when it catches them without a clean canasta (−250),
  // when the stock is running out anyway, or when it wins the game; otherwise keep building.
  const winsGame =
    view.scores[team] + ctx.melds.reduce((sum, m) => sum + meldPoints(m), 0) + GO_OUT_BONUS >= WINNING_SCORE;
  const goOutAllowed = lateGame || !opponentsCanGoOut || winsGame;
  const mayOpenFromHand = lateGame || opponentsCanGoOut;
  const fresh = needsOpening && !mayOpenFromHand ? { plays: [], remaining } : planNewMelds(remaining, false);
  for (const play of fresh.plays) {
    const cards = playCards([play], view.hand);
    // A run one or two cards short of joining a team meld into a canasta waits for the gap.
    if (!lateGame && joinsMeldIntoCanasta(cards, ctx.melds)) continue;
    plays.push(play);
    remaining = without(remaining, cards);
  }

  // Not enough to open with clean runs: the cleanest melds that reach the minimum.
  if (needsOpening && mayOpenFromHand && points(playCards(plays, view.hand)) < ctx.openingMinimum) {
    plays = cleanestOpening({ hand: view.hand, keepInHand: 2, need: ctx.openingMinimum }) ?? [];
    remaining = without(view.hand, playCards(plays, view.hand));
  }

  const addDirtyRun = () => {
    const wild = remaining.find(isWildCard);
    if (!wild) return false;
    const run = findDirtyRun(
      remaining.filter((c) => c !== wild),
      wild,
    );
    if (!run) return false;
    plays.push({ type: "newMeld", cardIds: run.map((c) => c.id) });
    remaining = without(remaining, run);
    return true;
  };
  if (teamHasClean && view.stockCount <= LATE_DIRTY_STOCK) {
    // Late with the clean canasta secured: wilds only cost points if caught in hand.
    // Without a clean canasta the round scores −250 whatever is on the table, so a dirty meld
    // gains nothing and spends a wild: keep it for later.
    while (addDirtyRun()) {}
  } else if (teamHasClean && goOutAllowed) {
    // Wilds stay in hand for later, unless laying them lets us go out now.
    const saved = { plays: [...plays], remaining: [...remaining] };
    dirtySixes();
    while (addDirtyRun()) {}
    if (remaining.length > 1) ({ plays, remaining } = saved);
  }

  if (needsOpening && points(playCards(plays, view.hand)) < ctx.openingMinimum) {
    plays = [];
    remaining = [...view.hand];
  }

  // The team must always keep a clean meld on the table: drop wild plays that break that.
  const afterPlays = resolvePlays(context(view), plays);
  if (afterPlays.ok && !keepsACleanMeld(afterPlays.value.melds)) {
    const usesWild = (p: Play) => playCards([p], view.hand).some(isWildCard);
    remaining.push(...playCards(plays.filter(usesWild), view.hand));
    plays = plays.filter((p) => !usesWild(p));
  }
  if (needsOpening && points(playCards(plays, view.hand)) < ctx.openingMinimum) {
    plays = [];
    remaining = [...view.hand];
  }

  // Still grow the canasta when that empties the hand enough to go out.
  const stillHeld = heldForCanasta
    .map((h) => ({ ...h, cards: h.cards.filter((c) => remaining.includes(c)) }))
    .filter((h) => h.cards.length > 0);
  const heldCount = stillHeld.reduce((n, h) => n + h.cards.length, 0);
  if (heldCount > 0 && remaining.length - heldCount <= 1) {
    for (const h of stillHeld) {
      plays.push({ type: "extendMeld", meldId: h.meldId, cardIds: h.cards.map((c) => c.id) });
      remaining = without(remaining, h.cards);
    }
  }

  // 4. Never strand an empty hand without a clean canasta; go out when we can.
  const canGoOutWith = (ps: Play[]) => {
    const r = resolveTurnEnd(context(view), ps, null);
    return r.ok;
  };
  if (goOutAllowed && remaining.length === 0 && canGoOutWith(plays)) {
    return { type: "commitTurn", plays, discard: null };
  }
  const afterPlaysHasClean = (() => {
    const r = resolveTurnEnd(context(view), plays, remaining[0]?.id ?? null);
    return r.ok ? hasCleanCanasta(r.value.melds) : false;
  })();
  if (goOutAllowed && remaining.length === 1 && afterPlaysHasClean) {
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

  // 5. Discard. A big pile gets locked with a black 3, like people do: nobody can take it next.
  //    Late in the round, 2s and jokers lock it too.
  const next = nextSeat(view.seat);
  const locks = remaining.filter(locksDiscardPile);
  const blackThree = locks.find((c) => c.rank === "3");
  // Discards left for this seat, this one included: enough locks for all of them means the
  // pile is never given away again.
  const discardsLeft = Math.floor(view.stockCount / 4) + 1;
  const lockNow = lateGame && locks.length >= discardsLeft;
  const discard =
    blackThree && (lockNow || view.discardPile.length + 1 >= LOCK_PILE_AT)
      ? blackThree
      : lockNow
        ? (locks.find((c) => c.rank === "2") ?? (locks[0] as Card))
        : chooseDiscard({
            wildKeep: lateGame ? LATE_WILD_KEEP : undefined,
            hand: remaining,
            ownMelds: ctx.melds,
            pileSize: view.discardPile.length + 1,
            takeRisk: (card) => takeRisk(view, card, next),
          });

  const action: Action = { type: "commitTurn", plays, discard: discard.id };
  if (resolveTurnEnd(context(view), plays, discard.id).ok) return action;
  return fallbackCommit(view);
}

/** Another player holds few cards and their team has the clean canasta it takes to go out. */
function someoneMayGoOut(view: PlayerView): boolean {
  return ([0, 1, 2, 3] as const).some(
    (seat) =>
      seat !== view.seat && view.handCounts[seat] <= FEW_CARDS && hasCleanCanasta(view.melds[teamOf(seat)]),
  );
}

/** The longest part of an extension that still fits the meld once its 2s stay in hand. */
function withoutTwos(meld: Meld, ext: readonly Card[]): Card[] {
  return naturalExtensions(
    meld,
    ext.filter((c) => c.rank !== "2"),
  );
}

/** Cards a run needs to connect with a meld of the same suit, or null if it can't. */
function gapToMeld(run: readonly Card[], meld: Meld): number | null {
  const arranged = arrangeMeld(run);
  if (!arranged || arranged.suit !== meld.suit) return null;
  const runMin = arranged.slots[0]?.position ?? 0;
  const runMax = arranged.slots.at(-1)?.position ?? 0;
  const meldMin = meld.slots[0]?.position ?? 0;
  const meldMax = meld.slots.at(-1)?.position ?? 0;
  if (runMin > meldMax) return runMin - meldMax - 1;
  if (meldMin > runMax) return meldMin - runMax - 1;
  return null; // overlapping ranges can't join
}

const MAX_GAP_TO_WAIT_FOR = 2;

/**
 * True when laying `run` as its own meld would waste it: it sits one or two cards away from a
 * team meld of the same suit and, once the gap is filled, the two together would be a canasta.
 */
function joinsMeldIntoCanasta(run: readonly Card[], melds: readonly Meld[]): boolean {
  return melds.some((meld) => {
    const gap = gapToMeld(run, meld);
    return gap !== null && gap > 0 && gap <= MAX_GAP_TO_WAIT_FOR && run.length + meld.slots.length + gap >= 7;
  });
}

/** Always-legal fallback: no plays, discard the least useful card. */
function fallbackCommit(view: PlayerView): Action {
  const next = nextSeat(view.seat);
  const discard = chooseDiscard({
    hand: view.hand,
    ownMelds: view.melds[view.team],
    pileSize: view.discardPile.length + 1,
    takeRisk: (card) => takeRisk(view, card, next),
  });
  return { type: "commitTurn", plays: [], discard: discard.id };
}

export type { Meld };
