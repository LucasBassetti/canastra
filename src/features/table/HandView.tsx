import { useDndContext } from "@dnd-kit/core";
import { rectSortingStrategy, SortableContext, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { type CSSProperties, type PointerEvent, useRef } from "react";
import type { Card, CardId } from "../../../engine/cards";
import { t } from "../../i18n/pt-BR";
import { EASE_OUT } from "../../lib/motion";
import { PlayingCard } from "../../ui/PlayingCard";
import type { HandGroup } from "./handGroups";
import { cancelPendingDrag, DROP_HAND, STAGED_DRAG_PREFIX, useDraggedIds, useDropTarget } from "./TableDnd";
import { useFlip } from "./useFlip";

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
  /** Swiping across cards sets the selection to these ids. */
  onSwipeSelect?: (ids: CardId[]) => void;
  /** Card borrowed from the discard pile while taking it. */
  pileCardId?: CardId | null;
  /** Card just drawn from the stock. */
  newCardId?: CardId | null;
  disabled?: boolean;
};

/**
 * The player's hand in up to three rows. Tap to select; drag to rearrange or onto the table
 * (the drag context lives in TableDnd so cards can travel to melds and the pile).
 */
export function HandView(props: HandViewProps) {
  const { cards, groups } = props;
  const ids = cards.map((c) => c.id);
  const groupColor = new Map<CardId, string>();
  groups.forEach((g, i) => {
    for (const c of g.cards) groupColor.set(c.id, GROUP_COLORS[i % GROUP_COLORS.length] as string);
  });

  const rows = splitRows(cards);
  const root = useRef<HTMLElement>(null);
  // While dragging, dnd-kit moves the cards itself.
  const activeDrag = useDndContext().active;
  const dragging = activeDrag !== null;
  useFlip(root, ids.join(), dragging);
  // While a staged meld is being dragged, the hand is where it goes back.
  const returning = String(activeDrag?.id ?? "").startsWith(STAGED_DRAG_PREFIX);
  const handDrop = useDropTarget(DROP_HAND, returning);
  const swipe = useHoldToSelect(props);

  return (
    <section
      ref={(el) => {
        root.current = el;
        handDrop.setNodeRef(el);
      }}
      data-fly="hand"
      aria-label={t.table.yourHand}
      onPointerDown={swipe.onPointerDown}
      onPointerMove={swipe.onPointerMove}
      onPointerUp={swipe.onPointerUp}
      onPointerCancel={swipe.onPointerUp}
      className={`relative px-2 pt-4 [--hand-card-w:min(66px,calc((100vw-40px)/5.9))] [--row-w:calc(min(100vw,520px)-40px)] rounded-2xl transition-[background-color] duration-150 ${returning ? (handDrop.isOver ? "bg-turn/25" : "bg-white/8") : ""}`}
    >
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
    </section>
  );
}

/** Card id under a screen point, if it's a card in the hand. */
function cardIdAt(x: number, y: number): CardId | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-flip-id]");
  return (el?.dataset.flipId as CardId | undefined) ?? null;
}

/** Holding still this long on a card starts selecting (moving earlier drags the card). */
const LONG_PRESS_MS = 350;
/** Moving this far before the long press means a drag (matches TableDnd's distance). */
const DRAG_SLOP = 8;
/** Ignore the click that ends a selecting press, so the last card isn't toggled back. */
let selectJustEnded = false;

/**
 * Press and hold to select: holding still on a card for LONG_PRESS_MS selects it (or deselects
 * it, if it was selected); keep the finger down and slide over its neighbours to do the same to
 * them. Moving before that is a normal drag of the card (TableDnd).
 */
function useHoldToSelect({ selectedIds, onSwipeSelect, disabled }: HandViewProps) {
  const state = useRef<{
    x: number;
    y: number;
    select: boolean;
    base: Set<CardId>;
    touched: Set<CardId>;
    active: boolean;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);

  const apply = () => {
    const s = state.current;
    if (!s || !onSwipeSelect) return;
    const next = new Set(s.base);
    for (const id of s.touched) {
      if (s.select) next.add(id);
      else next.delete(id);
    }
    onSwipeSelect([...next]);
  };

  const stop = () => {
    if (state.current) clearTimeout(state.current.timer);
    state.current = null;
  };

  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      stop();
      if (disabled || !onSwipeSelect) return;
      const id = cardIdAt(e.clientX, e.clientY);
      if (!id) return;
      const timer = setTimeout(() => {
        const s = state.current;
        if (!s) return;
        s.active = true;
        cancelPendingDrag(); // this press selects; it won't become a drag
        navigator.vibrate?.(10);
        apply();
      }, LONG_PRESS_MS);
      state.current = {
        x: e.clientX,
        y: e.clientY,
        select: !selectedIds.has(id),
        base: new Set(selectedIds),
        touched: new Set([id]),
        active: false,
        timer,
      };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const s = state.current;
      if (!s) return;
      if (!s.active) {
        // Moved before the long press: it's a drag, not a selection.
        if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > DRAG_SLOP) stop();
        return;
      }
      const id = cardIdAt(e.clientX, e.clientY);
      if (id && !s.touched.has(id)) {
        s.touched.add(id);
        apply();
      }
    },
    onPointerUp: () => {
      if (state.current?.active) {
        selectJustEnded = true;
        setTimeout(() => {
          selectJustEnded = false;
        }, 0);
      }
      stop();
    },
  };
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
  // Cards moving with the dragged one (a selection) dim in place too.
  const inDraggedGroup = useDraggedIds().includes(card.id);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
  });
  const selected = selectedIds.has(card.id);
  const isNew = card.id === newCardId;
  const badge = card.id === pileCardId ? t.table.fromPile : card.id === newCardId ? t.table.newCard : null;

  return (
    <button
      ref={setNodeRef}
      type="button"
      data-flip-id={card.id}
      {...attributes}
      {...listeners}
      aria-pressed={selected}
      aria-label={`${t.cardName(card.rank, card.suit)}${badge ? `, ${badge}` : ""}`}
      // Stays enabled off-turn so the hand can be rearranged while others play.
      onClick={() => {
        if (!disabled && !selectJustEnded) onToggle(card.id);
      }}
      style={{
        transform: CSS.Translate.toString(transform),
        // dnd-kit's own transition plus a quick lift when the card is selected.
        transition: [transition, `translate 160ms ${EASE_OUT}`].filter(Boolean).join(", "),
        touchAction: "none",
        // iOS: a long press would start a text selection or the callout menu and cancel the drag.
        WebkitTouchCallout: "none",
        WebkitUserSelect: "none",
        userSelect: "none",
        marginLeft: first ? undefined : FIT_OVERLAP,
      }}
      className={`relative rounded-[8px] ${
        selected ? "-translate-y-[16px]" : ""
      } ${isDragging || inDraggedGroup ? "opacity-35" : ""}`}
    >
      <PlayingCard card={card} size="hand" selected={selected} className={isNew ? "drawn-pop" : ""} />
      {color && (
        // Inside the card's top edge so it clearly belongs to this card in either row.
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[7px] rounded-t-[8px]"
          style={{ background: color }}
        />
      )}
      {card.id === pileCardId && (
        <span className="absolute inset-x-1 bottom-1 rounded bg-ink-black px-1 text-center text-[12px] font-bold text-white">
          {badge}
        </span>
      )}
      {isNew && (
        // The card just drawn: a green ring that keeps pulsing until the turn moves on.
        // (Its name still says "nova" to screen readers.)
        <span
          aria-hidden="true"
          className="drawn-glow pointer-events-none absolute inset-0 rounded-[8px] outline-[3px] outline-[#16a34a] outline-solid"
        />
      )}
    </button>
  );
}
