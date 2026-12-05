import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove, rectSortingStrategy, SortableContext, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { CSSProperties } from "react";
import type { Card, CardId } from "../../../engine/cards";
import { t } from "../../i18n/pt-BR";
import { PlayingCard } from "../../ui/PlayingCard";
import type { HandGroup } from "./handGroups";

const SINGLE_ROW_MAX = 8;
const TWO_ROWS_MAX = 24;

/** Splits the hand into 1, 2 or 3 balanced rows. */
function splitRows<T>(cards: T[]): T[][] {
  const count = cards.length <= SINGLE_ROW_MAX ? 1 : cards.length <= TWO_ROWS_MAX ? 2 : 3;
  const size = Math.ceil(cards.length / count);
  return Array.from({ length: count }, (_, i) => cards.slice(i * size, (i + 1) * size)).filter(
    (r) => r.length > 0,
  );
}

/**
 * Overlap so a row of --k cards always fits the hand's width: the usual 34% overlap,
 * or tighter when the row is long.
 */
const FIT_OVERLAP =
  "min(calc(var(--hand-card-w) * -0.34), calc((var(--row-w) - var(--k) * var(--hand-card-w)) / (var(--k) - 1)))";
// No green: green is reserved for the "nova" (just drawn) marker and positive states.
export const GROUP_COLORS = ["#a855f7", "#f97316", "#06b6d4", "#ec4899", "#eab308", "#3b82f6"];

type HandViewProps = {
  /** In the player's own order. */
  cards: Card[];
  groups: HandGroup[];
  selectedIds: ReadonlySet<CardId>;
  onToggle: (id: CardId) => void;
  onReorder: (ids: CardId[]) => void;
  /** Card borrowed from the discard pile while taking it. */
  pileCardId?: CardId | null;
  /** Card just drawn from the stock. */
  newCardId?: CardId | null;
  disabled?: boolean;
};

/** The player's hand in up to two rows. Tap to select; drag to rearrange. */
export function HandView(props: HandViewProps) {
  const { cards, groups, onReorder } = props;
  // A short drag threshold keeps taps as taps (select) and longer moves as drags (reorder).
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const ids = cards.map((c) => c.id);
  const groupColor = new Map<CardId, string>();
  groups.forEach((g, i) => {
    for (const c of g.cards) groupColor.set(c.id, GROUP_COLORS[i % GROUP_COLORS.length] as string);
  });

  const rows = splitRows(cards);

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    onReorder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  };

  return (
    <section
      aria-label={t.table.yourHand}
      className="px-2 pt-4 [--hand-card-w:min(66px,calc((100vw-40px)/5.9))] [--row-w:calc(min(100vw,520px)-40px)]"
    >
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={rectSortingStrategy}>
          {rows.map((row, rowIndex) => (
            <div
              key={["top-row", "middle-row", "bottom-row"][rowIndex]}
              style={{ "--k": row.length } as CSSProperties}
              className={`flex justify-center ${rowIndex > 0 ? "mt-[calc(var(--hand-card-w)*-0.62)]" : ""}`}
            >
              {row.map((card, i) => (
                <SortableCard
                  key={card.id}
                  card={card}
                  first={i === 0}
                  color={groupColor.get(card.id)}
                  {...props}
                />
              ))}
            </div>
          ))}
        </SortableContext>
      </DndContext>
    </section>
  );
}

type SortableCardProps = HandViewProps & { card: Card; first: boolean; color: string | undefined };

function SortableCard({
  card,
  first,
  color,
  selectedIds,
  onToggle,
  pileCardId,
  newCardId,
  disabled,
}: SortableCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
  });
  const selected = selectedIds.has(card.id);
  const badge = card.id === pileCardId ? t.table.fromPile : card.id === newCardId ? t.table.newCard : null;

  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      aria-pressed={selected}
      aria-label={`${t.cardName(card.rank, card.suit)}${badge ? `, ${badge}` : ""}`}
      // Stays enabled off-turn so the hand can be rearranged while others play.
      onClick={() => {
        if (!disabled) onToggle(card.id);
      }}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        touchAction: "none",
        marginLeft: first ? undefined : FIT_OVERLAP,
      }}
      className={`relative rounded-[8px] ${
        selected ? "-translate-y-[16px]" : ""
      } ${isDragging ? "z-30 scale-105 shadow-2xl" : ""}`}
    >
      <PlayingCard card={card} size="hand" selected={selected} />
      {color && (
        // Inside the card's top edge so it clearly belongs to this card in either row.
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[7px] rounded-t-[8px]"
          style={{ background: color }}
        />
      )}
      {badge && (
        <span
          className={`absolute inset-x-1 bottom-1 rounded px-1 text-center text-[12px] font-bold ${
            card.id === newCardId ? "bg-[#16a34a] text-white" : "bg-ink-black text-white"
          }`}
        >
          {badge}
        </span>
      )}
      {card.id === newCardId && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[8px] ring-[3px] ring-[#16a34a]"
        />
      )}
    </button>
  );
}
