import { type Card, cardPoints, locksDiscardPile } from "../engine/cards";
import { arrangeMeld, type Meld } from "../engine/melds";
import { isWildCard, positionsOf } from "./runs";

export type DiscardContext = {
  hand: readonly Card[];
  ownMelds: readonly Meld[];
  pileSize: number;
  /** Probability (0..1) that this discard lets the next player take the pile. */
  takeRisk: (card: Card) => number;
  /** How much a wild is worth keeping (default WILD_KEEP; less when the round is ending). */
  wildKeep?: number;
};

const WILD_KEEP = 200;

const distance = (a: Card, b: Card) => {
  let best = Number.POSITIVE_INFINITY;
  for (const pa of positionsOf(a)) for (const pb of positionsOf(b)) best = Math.min(best, Math.abs(pa - pb));
  return best;
};

/**
 * A card that locks the pile (2, joker, black 3) is a safe discard we can play whenever every
 * other discard is risky. Spending it early wastes that safety, so it carries a reserve value.
 */
const SAFE_DISCARD_RESERVE = 45;

/** How much we want to keep this card. */
function keepValue(card: Card, ctx: DiscardContext): number {
  if (isWildCard(card)) return ctx.wildKeep ?? WILD_KEEP;
  let value = locksDiscardPile(card) ? SAFE_DISCARD_RESERVE : 0;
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

/** Cost of handing over the pile: risk weighted by how many cards it would give away. */
function danger(card: Card, ctx: DiscardContext): number {
  if (locksDiscardPile(card)) return 0; // the next player can't take a locked pile
  return 100 * ctx.takeRisk(card) * (1 + ctx.pileSize / 6);
}

export const discardScore = (card: Card, ctx: DiscardContext) =>
  keepValue(card, ctx) + danger(card, ctx) - cardPoints(card) * 0.5;

/** Picks the card to discard: lowest keep value plus danger, dumping points on ties. */
export function chooseDiscard(ctx: DiscardContext): Card {
  let best: Card | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const card of ctx.hand) {
    const score = discardScore(card, ctx);
    if (score < bestScore) {
      best = card;
      bestScore = score;
    }
  }
  if (!best) throw new Error("Cannot discard from an empty hand");
  return best;
}
