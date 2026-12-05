import type { Card } from "../../engine/cards";
import { isRed } from "../../engine/cards";
import { SUIT_SYMBOL } from "./PlayingCard";

/** Inline card reference for running text, e.g. "Comprou [Q♠]". */
export function CardChip({ card }: { card: Card }) {
  const joker = card.rank === "JOKER";
  const ink = joker ? "text-ink-joker" : isRed(card) ? "text-ink-red" : "text-ink-black";
  return (
    <span
      className={`inline-flex items-baseline gap-0.5 rounded-md bg-card-face px-1.5 py-px align-baseline text-[16px] leading-tight font-extrabold shadow-[0_1px_2px_rgb(0_0_0/0.35)] ${ink}`}
    >
      {joker ? "Joker" : card.rank}
      {!joker && card.suit && <span>{SUIT_SYMBOL[card.suit]}</span>}
    </span>
  );
}
