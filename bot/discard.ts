import { type Card, cardPoints, locksDiscardPile } from "../engine/cards";
import { arrangeMeld, isDirty, type Meld } from "../engine/melds";
import { isWildCard, positionsOf } from "./runs";

export type DiscardContext = {
  hand: readonly Card[];
  opponentMelds: readonly Meld[];
  ownMelds: readonly Meld[];
  /** Cards the next player (the opponent who can take the pile) discarded this round. */
  nextPlayerDiscards: readonly Card[];
  pileSize: number;
  nextPlayerTeamOpened: boolean;
};

const distance = (a: Card, b: Card) => {
  let best = Number.POSITIVE_INFINITY;
  for (const pa of positionsOf(a)) for (const pb of positionsOf(b)) best = Math.min(best, Math.abs(pa - pb));
  return best;
};

/** How much we want to keep this card. */
function keepValue(card: Card, ctx: DiscardContext): number {
  if (isWildCard(card)) return 200;
  let value = 0;
  for (const other of ctx.hand) {
    if (other === card || other.suit !== card.suit || isWildCard(other)) continue;
    const d = distance(card, other);
    if (d === 0)
      value -= 5; // duplicate: one copy is spare
    else if (d === 1) value += 25;
    else if (d === 2) value += 12;
  }
  for (const meld of ctx.ownMelds) {
    if (meld.suit === card.suit && arrangeMeld([...meld.slots.map((s) => s.card), card])) value += 60;
  }
  return value;
}

/** How likely this card hands the discard pile to the next opponent. */
function danger(card: Card, ctx: DiscardContext): number {
  if (locksDiscardPile(card)) return -40; // safe and also blocks the pile for them
  let risk = 15;
  for (const meld of ctx.opponentMelds) {
    if (isDirty(meld) || meld.suit !== card.suit) continue;
    const arrangement = arrangeMeld([...meld.slots.map((s) => s.card), card]);
    if (arrangement && !arrangement.slots.some((s) => s.isWild)) risk += 70;
  }
  if (ctx.nextPlayerDiscards.some((d) => d.suit === card.suit && distance(d, card) <= 1)) risk -= 10;
  if (!ctx.nextPlayerTeamOpened) risk *= 0.6;
  return risk * (1 + ctx.pileSize / 6);
}

/** Picks the card to discard: lowest keep value plus danger, dumping points on ties. */
export function chooseDiscard(ctx: DiscardContext): Card {
  let best: Card | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const card of ctx.hand) {
    const score = keepValue(card, ctx) + danger(card, ctx) - cardPoints(card) * 0.5;
    if (score < bestScore) {
      best = card;
      bestScore = score;
    }
  }
  if (!best) throw new Error("Cannot discard from an empty hand");
  return best;
}

export const discardScore = (card: Card, ctx: DiscardContext) =>
  keepValue(card, ctx) + danger(card, ctx) - cardPoints(card) * 0.5;
