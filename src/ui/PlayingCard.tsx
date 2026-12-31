import type { Card, Suit } from "../../engine/cards";
import { isRed } from "../../engine/cards";
import { CardBack } from "./CardBack";
import { JokerArt } from "./JokerArt";

// U+FE0E forces text presentation so iOS doesn't render the suits as emoji.
export const SUIT_SYMBOL: Record<Suit, string> = {
  S: "♠︎",
  H: "♥︎",
  D: "♦︎",
  C: "♣︎",
};
export type CardSize = "meld" | "pile" | "mini" | "hand";

const SIZE_CLASSES: Record<
  CardSize,
  { box: string; rank: string; suit: string; pip: string; jokerLetters: string }
> = {
  meld: {
    box: "w-[var(--meld-card-w)] h-[calc(var(--meld-card-w)*1.4)] rounded-[6px]",
    // Meld cards scale with --meld-card-w (fitted per team panel); fonts follow the card.
    rank: "text-[max(12px,calc(var(--meld-card-w)*0.42))]",
    suit: "text-[max(11px,calc(var(--meld-card-w)*0.37))]",
    pip: "text-[calc(var(--meld-card-w)*0.65)]",
    jokerLetters: "text-[max(8px,calc(var(--meld-card-w)*0.24))]",
  },
  pile: {
    box: "w-[62px] h-[86px] rounded-[8px]",
    rank: "text-[24px]",
    suit: "text-[20px]",
    pip: "text-[40px]",
    jokerLetters: "text-[15px]",
  },
  // Stock and pile while the middle of the table is a thin strip: no big pip, larger index.
  mini: {
    box: "w-[38px] h-[53px] rounded-[6px]",
    rank: "text-[21px]",
    suit: "text-[18px]",
    pip: "hidden",
    jokerLetters: "text-[9px]",
  },
  hand: {
    box: "w-[var(--hand-card-w)] h-[calc(var(--hand-card-w)*1.4)] rounded-[8px]",
    rank: "text-[24px]",
    suit: "text-[20px]",
    pip: "text-[38px]",
    jokerLetters: "text-[15px]",
  },
};

const JOKER_LETTERS = ["J", "O", "K", "E", "R"];

type PlayingCardProps = {
  /** null renders the card back. */
  card: Card | null;
  size: CardSize;
  selected?: boolean;
  className?: string;
  /** Small meld cards: only the corner suit, without the big pip peeking out under it. */
  compact?: boolean;
};

export function PlayingCard({
  card,
  size,
  selected = false,
  className = "",
  compact = false,
}: PlayingCardProps) {
  const s = SIZE_CLASSES[size];

  if (card === null) {
    return (
      <div
        aria-hidden="true"
        className={`${s.box} ${className} relative shrink-0 overflow-hidden bg-card-face shadow-[0_1px_3px_rgb(0_0_0/0.45)] ring-1 ring-black/10`}
      >
        <CardBack />
      </div>
    );
  }

  if (card.rank === "JOKER") {
    // Like real decks, half the jokers are printed in black and half in red.
    const ink = Number(card.id.slice(2)) % 2 === 0 ? "text-ink-red" : "text-ink-black";
    return (
      <div
        aria-hidden="true"
        className={`${s.box} ${ink} ${className} relative shrink-0 select-none overflow-hidden ${selected ? "bg-selected outline-[3px] outline-us-strong outline-solid" : "bg-card-face"} border border-card-edge shadow-[0_1px_3px_rgb(0_0_0/0.45)]`}
      >
        <div
          className={`absolute top-[3px] left-[4px] flex flex-col items-center font-serif leading-[0.95] font-black ${s.jokerLetters}`}
        >
          {JOKER_LETTERS.map((letter, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed letters
            <span key={i}>{letter}</span>
          ))}
        </div>
        <JokerArt className="absolute right-[1px] bottom-[3px] w-[80%]" />
      </div>
    );
  }

  const ink = isRed(card) ? "text-ink-red" : "text-ink-black";
  const symbol = SUIT_SYMBOL[card.suit as Suit];

  return (
    <div
      aria-hidden="true"
      className={`${s.box} ${ink} ${className} relative shrink-0 select-none overflow-hidden ${selected ? "bg-selected outline-[3px] outline-us-strong outline-solid" : "bg-card-face"} border border-card-edge shadow-[0_1px_3px_rgb(0_0_0/0.45)]`}
    >
      <div className="absolute top-[3px] left-[3px] flex flex-col items-center leading-none">
        <span className={`${s.rank} font-extrabold tracking-[-0.04em]`}>
          {card.rank === "10" ? (
            // Condensed so "10" fits the narrow strip visible in overlapped melds.
            <span className="inline-block origin-left scale-x-[0.78] tracking-[-0.08em]">10</span>
          ) : (
            card.rank
          )}
        </span>
        <span className={`${s.suit} mt-[1px]`}>{symbol}</span>
      </div>
      {!compact && (
        <span className={`${s.pip} absolute right-[5px] bottom-[2px] leading-none`}>{symbol}</span>
      )}
    </div>
  );
}
