import { type Card, cardPoints } from "../../../engine/cards";
import { arrangeMeld, isDirty } from "../../../engine/melds";

export type HandGroup = { cards: Card[]; points: number; dirty: boolean };

/**
 * Melds the player has lined up in their hand, read left to right in their own order.
 * Each stretch of adjacent cards that forms a valid run becomes a group (longest first),
 * so where they put a 2, a joker or an ace decides which meld it counts for.
 */
export function detectHandGroups(cards: readonly Card[]): HandGroup[] {
  const groups: HandGroup[] = [];
  let i = 0;
  while (i < cards.length) {
    let found: HandGroup | null = null;
    for (let end = cards.length; end - i >= 3; end--) {
      const slice = cards.slice(i, end);
      const arrangement = arrangeMeld(slice);
      if (arrangement) {
        found = {
          cards: slice,
          points: slice.reduce((sum, c) => sum + cardPoints(c), 0),
          dirty: isDirty(arrangement),
        };
        break;
      }
    }
    if (found) {
      groups.push(found);
      i += found.cards.length;
    } else {
      i++;
    }
  }
  return groups;
}
