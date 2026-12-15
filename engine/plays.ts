import { type Card, type CardId, cardPoints } from "./cards";
import { arrangeMeld, isCanasta, isDirty, type Meld, meldCards } from "./melds";
import { hasCleanCanasta } from "./scoring";
import type { Play, RuleError } from "./types";

/** Everything needed to validate a set of plays for one team. Shared by server, client and bot. */
export type PlayContext = {
  hand: readonly Card[];
  melds: readonly Meld[];
  opened: boolean;
  openingMinimum: number;
  /** Meld that took the discard pile's top card this turn; it must stay clean (REGRAS §6.2). */
  pileMeldId?: string | null;
  /** Creates ids for new melds. */
  newMeldId: () => string;
};

export type ResolvedPlay =
  | { type: "laidDown"; meldId: string; cards: Card[] }
  | { type: "extended"; meldId: string; cards: Card[] };

export type PlaysOutcome = {
  hand: Card[];
  melds: Meld[];
  /** Card points laid down by these plays (opening minimum ignores canasta bonuses). */
  laidPoints: number;
  resolved: ResolvedPlay[];
};

export type Outcome<T> = { ok: true; value: T } | { ok: false; error: RuleError };

const ok = <T>(value: T): Outcome<T> => ({ ok: true, value });
const fail = <T>(error: RuleError): Outcome<T> => ({ ok: false, error });

/** Applies plays in order against a hand and the team's melds. Pure. */
export function resolvePlays(ctx: PlayContext, plays: readonly Play[]): Outcome<PlaysOutcome> {
  const hand = [...ctx.hand];
  const melds = ctx.melds.map((m) => ({ ...m, slots: [...m.slots] }));
  let laidPoints = 0;
  const resolved: ResolvedPlay[] = [];

  for (const play of plays) {
    if (play.cardIds.length === 0) return fail({ code: "INVALID_MELD", cardIds: [] });

    const cards: Card[] = [];
    for (const id of play.cardIds) {
      const index = hand.findIndex((c) => c.id === id);
      if (index === -1) return fail({ code: "CARD_NOT_IN_HAND", cardId: id });
      cards.push(...hand.splice(index, 1));
    }

    if (play.type === "newMeld") {
      const arrangement = arrangeMeld(cards);
      if (!arrangement) return fail({ code: "INVALID_MELD", cardIds: [...play.cardIds] });
      const meld: Meld = { id: ctx.newMeldId(), ...arrangement };
      melds.push(meld);
      resolved.push({ type: "laidDown", meldId: meld.id, cards });
    } else {
      const index = melds.findIndex((m) => m.id === play.meldId);
      const meld = melds[index];
      if (!meld) return fail({ code: "MELD_NOT_FOUND", meldId: play.meldId });
      const arrangement = arrangeMeld([...meldCards(meld), ...cards], {
        keepDirty: isCanasta(meld) && isDirty(meld),
      });
      if (!arrangement) return fail({ code: "INVALID_MELD", cardIds: [...play.cardIds] });
      if (meld.id === ctx.pileMeldId && arrangement.slots.some((s) => s.isWild)) {
        return fail({ code: "PILE_MELD_STAYS_CLEAN" });
      }
      melds[index] = { id: meld.id, ...arrangement };
      resolved.push({ type: "extended", meldId: meld.id, cards });
    }
    laidPoints += cards.reduce((sum, c) => sum + cardPoints(c), 0);
  }

  if (!ctx.opened && plays.length > 0 && laidPoints < ctx.openingMinimum) {
    return fail({ code: "OPENING_MINIMUM_NOT_MET", needed: ctx.openingMinimum, got: laidPoints });
  }

  return ok({ hand, melds, laidPoints, resolved });
}

/** A team with melds on the table must always keep at least one clean one (REGRAS §4.1). */
export const keepsACleanMeld = (melds: readonly Meld[]): boolean =>
  melds.length === 0 || melds.some((m) => !isDirty(m));

export type TurnEnd = PlaysOutcome & { discard: Card | null; wentOut: boolean };

/** Plays plus the end-of-turn rules: discard, going out, never an empty hand without a clean canasta. */
export function resolveTurnEnd(
  ctx: PlayContext,
  plays: readonly Play[],
  discardId: CardId | null,
): Outcome<TurnEnd> {
  const outcome = resolvePlays(ctx, plays);
  if (!outcome.ok) return outcome;
  const { hand, melds } = outcome.value;
  if (!keepsACleanMeld(melds)) return fail({ code: "NEEDS_CLEAN_MELD" });
  const canGoOut = hasCleanCanasta(melds);

  if (discardId === null) {
    if (hand.length > 0) return fail({ code: "MUST_DISCARD" });
    if (!canGoOut) return fail({ code: "MUST_KEEP_A_CARD" });
    return ok({ ...outcome.value, discard: null, wentOut: true });
  }

  const index = hand.findIndex((c) => c.id === discardId);
  if (index === -1) return fail({ code: "CARD_NOT_IN_HAND", cardId: discardId });
  const [discard] = hand.splice(index, 1) as [Card];
  if (hand.length === 0 && !canGoOut) return fail({ code: "MUST_KEEP_A_CARD" });
  return ok({ ...outcome.value, hand, discard, wentOut: hand.length === 0 });
}

/**
 * Taking the discard pile (REGRAS §6.2): the top card must end up in a clean meld,
 * either a new one or an extension of a clean meld the team already has.
 * The rest of the pile joins the hand, which must still allow a discard
 * (≥2 cards) unless the team can go out.
 */
export function resolveTakeDiscardPile(
  ctx: PlayContext,
  pile: readonly Card[],
  plays: readonly Play[],
): Outcome<PlaysOutcome> {
  const topCard = pile.at(-1);
  if (!topCard) return fail({ code: "DISCARD_PILE_EMPTY" });
  if (plays.length === 0) return fail({ code: "NO_PLAYS" });
  if (!plays.some((p) => p.cardIds.includes(topCard.id))) return fail({ code: "TOP_CARD_NOT_USED" });

  const target = plays.find((p) => p.cardIds.includes(topCard.id));
  if (target?.type === "extendMeld") {
    const meld = ctx.melds.find((m) => m.id === target.meldId);
    if (meld && isDirty(meld)) return fail({ code: "TOP_CARD_NOT_CLEAN" });
    // The top card has to fit the meld as it is on the table, on its own: a hand card can't
    // bridge the gap (3-6♣ on the table, A♣ on the pile and 2♣ in hand can't be taken).
    if (meld) {
      const alone = arrangeMeld([...meldCards(meld), topCard]);
      if (!alone || isDirty(alone)) return fail({ code: "TOP_CARD_NOT_ADJACENT" });
    }
  }

  const outcome = resolvePlays({ ...ctx, hand: [...ctx.hand, topCard] }, plays);
  if (!outcome.ok) return outcome;

  const holder = outcome.value.melds.find((m) => m.slots.some((s) => s.card.id === topCard.id));
  if (!holder || isDirty(holder)) return fail({ code: "TOP_CARD_NOT_CLEAN" });
  if (!keepsACleanMeld(outcome.value.melds)) return fail({ code: "NEEDS_CLEAN_MELD" });

  const hand = [...outcome.value.hand, ...pile.slice(0, -1)];
  if (hand.length < 2 && !hasCleanCanasta(outcome.value.melds)) return fail({ code: "MUST_KEEP_A_CARD" });
  return ok({ ...outcome.value, hand });
}
