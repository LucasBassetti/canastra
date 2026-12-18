import type { Card } from "../engine/cards";
import { arrangeMeld, isDirty } from "../engine/melds";
import { type Seat, teamOf } from "../engine/types";
import type { PlayerView } from "../engine/view";
import { positionsOf } from "./runs";

/** Suit + rank, ignoring which deck copy the card came from. */
export const cardKey = (card: Pick<Card, "suit" | "rank">) => `${card.suit ?? "J"}${card.rank}`;
const COPIES = 2;

/**
 * Cards we know a seat holds: everything it picked up from the discard pile this round,
 * minus what it has since melded or discarded.
 */
export function knownHandOf(view: PlayerView, seat: Seat): Card[] {
  if (view.known) return view.known[seat];
  const held = new Map<string, Card>();
  for (const event of view.log) {
    if (event.seat !== seat) continue;
    if (event.type === "tookDiscardPile") for (const c of event.cards) held.set(c.id, c);
    if (event.type === "laidDown" || event.type === "extended")
      for (const c of event.cards) held.delete(c.id);
    if (event.type === "discarded") held.delete(event.card.id);
  }
  return [...held.values()];
}

/**
 * Probability (0..1) that discarding `card` lets the next player take the discard pile:
 * either it extends one of their clean melds, or they likely hold two neighbours that make
 * a clean run with it. Uses only public information plus our own hand.
 */
export function takeRisk(view: PlayerView, card: Card, next: Seat): number {
  if (card.suit === null) return 0;
  const theirTeam = teamOf(next);

  for (const meld of view.melds[theirTeam]) {
    if (isDirty(meld) || meld.suit !== card.suit) continue;
    const arrangement = arrangeMeld([...meld.slots.map((s) => s.card), card]);
    if (arrangement && !isDirty(arrangement)) return 1;
  }

  // Count what is visible: our hand, every meld, the discard pile and known hands.
  const seen = new Map<string, number>();
  const see = (c: Card) => {
    seen.set(cardKey(c), (seen.get(cardKey(c)) ?? 0) + 1);
  };
  view.hand.forEach(see);
  for (const team of ["A", "B"] as const) {
    for (const meld of view.melds[team]) for (const slot of meld.slots) see(slot.card);
  }
  view.discardPile.forEach(see);
  see(card); // the card itself will be on the pile

  const theirKnown = knownHandOf(view, next);
  const othersKnown = ([0, 1, 2, 3] as Seat[])
    .filter((s) => s !== view.seat && s !== next)
    .flatMap((s) => knownHandOf(view, s));
  [...theirKnown, ...othersKnown].forEach(see);

  const theirUnknown = Math.max(0, view.handCounts[next] - theirKnown.length);
  const unseenPool = Math.max(
    1,
    view.stockCount +
      view.handCounts.reduce((sum, n, s) => (s === view.seat ? sum : sum + n), 0) -
      theirKnown.length -
      othersKnown.length,
  );

  // Probability that the next player holds a card at `position` of the card's suit.
  const holds = (position: number): number => {
    if (position < 1 || position > 14) return 0;
    const rank =
      position === 1 || position === 14
        ? "A"
        : position === 11
          ? "J"
          : position === 12
            ? "Q"
            : position === 13
              ? "K"
              : String(position);
    const key = `${card.suit}${rank}`;
    if (theirKnown.some((c) => cardKey(c) === key)) return 1;
    const unseen = Math.max(0, COPIES - (seen.get(key) ?? 0));
    if (unseen === 0) return 0;
    return 1 - (1 - Math.min(1, theirUnknown / unseenPool)) ** unseen;
  };

  let noRun = 1;
  for (const p of positionsOf(card)) {
    for (const [a, b] of [
      [p - 2, p - 1],
      [p - 1, p + 1],
      [p + 1, p + 2],
    ] as const) {
      noRun *= 1 - holds(a) * holds(b);
    }
  }
  const risk = 1 - noRun;
  // A team that hasn't opened also needs the opening minimum to take the pile.
  return view.opened[theirTeam] ? risk : risk * 0.5;
}
