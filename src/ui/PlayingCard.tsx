import type { Card, Suit } from "../../engine/cards";
import { isRed } from "../../engine/cards";

// U+FE0E forces text presentation so iOS doesn't render the suits as emoji.
const SUIT_SYMBOL: Record<Suit, string> = {
  S: "♠︎",
  H: "♥︎",
  D: "♦︎",
  C: "♣︎",
};
const JOKER_SYMBOL = "★︎";

export type CardSize = "meld" | "pile" | "hand";

const SIZE_CLASSES: Record<CardSize, { box: string; rank: string; suit: string; pip: string }> = {
  meld: {
    box: "w-[var(--meld-card-w)] h-[calc(var(--meld-card-w)*1.4)] rounded-[6px]",
    rank: "text-[19px]",
    suit: "text-[17px]",
    pip: "text-[30px]",
  },
  pile: {
    box: "w-[62px] h-[86px] rounded-[8px]",
    rank: "text-[24px]",
    suit: "text-[20px]",
    pip: "text-[40px]",
  },
  hand: {
    box: "w-[var(--hand-card-w)] h-[calc(var(--hand-card-w)*1.4)] rounded-[8px]",
    rank: "text-[24px]",
    suit: "text-[20px]",
    pip: "text-[38px]",
  },
};

type PlayingCardProps = {
  /** null renders the card back. */
  card: Card | null;
  size: CardSize;
  selected?: boolean;
  className?: string;
};

export function PlayingCard({ card, size, selected = false, className = "" }: PlayingCardProps) {
  const s = SIZE_CLASSES[size];

  if (card === null) {
    return (
      <div
        aria-hidden="true"
        className={`${s.box} ${className} relative shrink-0 border-2 border-card-face shadow-[0_1px_3px_rgb(0_0_0/0.45)]`}
        style={{
          background:
            "repeating-linear-gradient(45deg, var(--color-back-a) 0 6px, var(--color-back-b) 6px 12px)",
        }}
      >
        <div className="absolute inset-[4px] rounded-[3px] border border-card-face/40" />
      </div>
    );
  }

  const joker = card.rank === "JOKER";
  const ink = joker ? "text-ink-joker" : isRed(card) ? "text-ink-red" : "text-ink-black";
  const symbol = card.suit === null ? JOKER_SYMBOL : SUIT_SYMBOL[card.suit];

  return (
    <div
      aria-hidden="true"
      className={`${s.box} ${ink} ${className} relative shrink-0 select-none overflow-hidden ${selected ? "bg-selected outline-[3px] outline-us-strong outline-solid" : "bg-card-face"} border border-card-edge shadow-[0_1px_3px_rgb(0_0_0/0.45)]`}
    >
      <div className="absolute top-[3px] left-[3px] flex flex-col items-center leading-none">
        <span className={`${s.rank} font-extrabold tracking-[-0.04em]`}>
          {joker ? (
            JOKER_SYMBOL
          ) : card.rank === "10" ? (
            // Condensed so "10" fits the narrow strip visible in overlapped melds.
            <span className="inline-block origin-left scale-x-[0.78] tracking-[-0.08em]">10</span>
          ) : (
            card.rank
          )}
        </span>
        {!joker && <span className={`${s.suit} mt-[1px]`}>{symbol}</span>}
      </div>
      <span className={`${s.pip} absolute right-[5px] bottom-[2px] leading-none`}>{symbol}</span>
    </div>
  );
}
