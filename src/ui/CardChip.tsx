import type { Card } from "../../engine/cards";
import { isRed } from "../../engine/cards";
import { SUIT_SYMBOL } from "./PlayingCard";

/**
 * Inline card reference for running text, e.g. "Comprou [Q♠]". Plain inline on purpose: some
 * iPhones count an inline box as a line of its own, and a two-line limit then hid the second line.
 */
export function CardChip({ card }: { card: Card }) {
  const joker = card.rank === "JOKER";
  const ink = joker ? "text-ink-joker" : isRed(card) ? "text-ink-red" : "text-ink-black";
  return (
    <span
      className={`rounded-md bg-card-face px-1.5 py-px text-[16px] leading-tight whitespace-nowrap font-extrabold shadow-[0_1px_2px_rgb(0_0_0/0.35)] ${ink}`}
    >
      {joker ? "Joker" : card.rank}
      {!joker && card.suit && <span className="ml-0.5">{SUIT_SYMBOL[card.suit]}</span>}
    </span>
  );
}
