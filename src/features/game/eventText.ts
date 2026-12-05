import type { GameEvent } from "../../../engine/types";
import { t } from "../../i18n/pt-BR";
import type { SeatMeta } from "../table/types";

/** One-line description of the latest public event ("José descartou 7 de copas"). */
export function describeEvent(
  event: GameEvent | undefined,
  seats: SeatMeta[],
  mySeat: number,
): string | null {
  if (!event) return null;
  const name = event.seat === mySeat ? t.room.you : (seats[event.seat]?.name ?? t.table.bot);
  switch (event.type) {
    case "drewFromStock":
      return t.lastEvent.drewFromStock(name);
    case "redrew":
      return t.lastEvent.redrew(name, t.cardName(event.discarded.rank, event.discarded.suit));
    case "tookDiscardPile":
      return t.lastEvent.tookDiscardPile(name, event.cards.length);
    case "laidDown":
      return t.lastEvent.laidDown(name);
    case "extended":
      return t.lastEvent.extended(name);
    case "discarded":
      return t.lastEvent.discarded(name, t.cardName(event.card.rank, event.card.suit));
    case "wentOut":
      return t.lastEvent.wentOut(name);
  }
}
