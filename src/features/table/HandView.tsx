import type { Card, CardId } from "../../../engine/cards";
import { t } from "../../i18n/pt-BR";
import { PlayingCard } from "../../ui/PlayingCard";

const SINGLE_ROW_MAX = 8;

type HandViewProps = {
  cards: Card[];
  selectedIds: ReadonlySet<CardId>;
  onToggle: (id: CardId) => void;
  /** Card borrowed from the discard pile while taking it; shown with a badge. */
  pileCardId?: CardId | null;
  disabled?: boolean;
};

export function HandView({ cards, selectedIds, onToggle, pileCardId, disabled }: HandViewProps) {
  const firstRowSize = cards.length > SINGLE_ROW_MAX ? Math.ceil(cards.length / 2) : cards.length;
  const rows = [cards.slice(0, firstRowSize), cards.slice(firstRowSize)].filter((r) => r.length > 0);

  return (
    <section
      aria-label={t.table.yourHand}
      className="px-3 pt-4 [--hand-card-w:min(66px,calc((100vw-24px)/5.9))]"
    >
      {rows.map((row, rowIndex) => (
        <div
          key={rowIndex === 0 ? "top-row" : "bottom-row"}
          className={`flex justify-center ${rowIndex > 0 ? "mt-[calc(var(--hand-card-w)*-0.62)]" : ""}`}
        >
          {row.map((card, i) => {
            const selected = selectedIds.has(card.id);
            return (
              <button
                key={card.id}
                type="button"
                aria-pressed={selected}
                aria-label={`${t.cardName(card.rank, card.suit)}${card.id === pileCardId ? `, ${t.table.fromPile}` : ""}`}
                disabled={disabled}
                onClick={() => onToggle(card.id)}
                className={`relative rounded-[8px] transition-transform duration-150 motion-reduce:transition-none ${
                  i === 0 ? "" : "-ml-[calc(var(--hand-card-w)*0.34)]"
                } ${selected ? "-translate-y-[20px]" : ""}`}
              >
                <PlayingCard card={card} size="hand" selected={selected} />
                {card.id === pileCardId && (
                  <span className="absolute inset-x-1 bottom-1 rounded bg-ink-black px-1 text-center text-[12px] font-bold text-white">
                    {t.table.fromPile}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}
    </section>
  );
}
