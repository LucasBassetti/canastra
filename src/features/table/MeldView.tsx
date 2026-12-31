import { useDraggable } from "@dnd-kit/core";
import { t } from "../../i18n/pt-BR";
import { PlayingCard } from "../../ui/PlayingCard";
import { dropIdForMeld, STAGED_DRAG_PREFIX, useDropTarget } from "./TableDnd";
import type { MeldViewModel } from "./types";
import { useNewIds } from "./useNewIds";

const CANASTA_LENGTH = 7;

type MeldViewProps = {
  meld: MeldViewModel;
  /** When set, the meld is a button (e.g. to add selected cards to it). */
  onPress?: () => void;
  /** True for melds that appear after the table is on screen: their cards animate in. */
  animateOnMount?: boolean;
  /** White outline marking the meld as a place to add the selected cards. */
  outlined?: boolean;
  /** Fades the meld back when the selected cards don't fit it. */
  dimmed?: boolean;
  /**
   * Small cards: one suit per card (no big pip under the corner one) and the LIMPA/SUJA
   * ribbon shrinks to a colored line, so the suits stay readable.
   */
  compact?: boolean;
  /** Accepts cards dragged from the hand. */
  droppable?: boolean;
};

export function MeldView({
  meld,
  onPress,
  animateOnMount = false,
  outlined = false,
  dimmed = false,
  compact = false,
  droppable = false,
}: MeldViewProps) {
  const drop = useDropTarget(dropIdForMeld(meld.id), droppable);
  // Our melds staged this turn can be dragged back to the hand (besides tapping them).
  const canDragBack = meld.isStaged && onPress !== undefined;
  const drag = useDraggable({ id: `${STAGED_DRAG_PREFIX}${meld.id}`, disabled: !canDragBack });
  // While cards are being dragged, only the melds they fit are outlined (the one under the
  // finger gets the strong yellow ring) and the rest fade back, like with a tap selection.
  const dropRing = drop.isOver
    ? "outline-[3px] outline-turn outline-solid scale-[1.04]"
    : drop.fits
      ? "outline-2 outline-white/80 outline-dashed"
      : "";
  const faded = drop.dragging ? !drop.fits : dimmed;
  const freshIds = useNewIds(
    meld.cards.map((c) => c.id),
    animateOnMount,
  );
  const isCanasta = meld.cards.length >= CANASTA_LENGTH;
  const kindLabel = meld.isDirty ? t.table.dirty : t.table.clean;
  const suit = meld.cards.find((c) => c.suit !== null)?.suit ?? null;
  const label = t.meldLabel(suit, meld.cards.length, isCanasta, meld.isDirty);

  const content = (
    <>
      <div className="flex">
        {meld.cards.map((card, i) => (
          <PlayingCard
            key={card.id}
            card={card}
            size="meld"
            compact={compact}
            className={`${i === 0 ? "" : "-ml-[calc(var(--meld-card-w)*0.53)]"} ${freshIds.has(card.id) ? "card-enter" : ""}`}
          />
        ))}
      </div>
      {isCanasta &&
        (compact ? (
          <span
            aria-hidden="true"
            // On a white card the light "suja" gray vanished: the line uses a dark slate instead.
            className={`absolute inset-x-0 bottom-0 h-[6px] rounded-b-[6px] ${
              meld.isDirty ? "bg-ribbon-dirty" : "bg-ribbon-clean"
            }`}
          />
        ) : (
          <span
            className={`absolute inset-x-0 bottom-0 rounded-b-[6px] py-[1px] text-center text-[max(10px,calc(var(--meld-card-w)*0.3))] font-extrabold uppercase tracking-wide ${
              meld.isDirty ? "bg-ribbon-dirty text-white" : "bg-ribbon-clean text-ink-black"
            }`}
          >
            {kindLabel}
          </span>
        ))}
    </>
  );

  if (onPress) {
    return (
      <button
        ref={(el) => {
          drop.setNodeRef(el);
          drag.setNodeRef(el);
        }}
        type="button"
        data-glide={`meld-${meld.id}`}
        data-glide-as="scale"
        {...(canDragBack ? { ...drag.attributes, ...drag.listeners } : {})}
        style={canDragBack ? { touchAction: "none" } : undefined}
        onClick={onPress}
        aria-label={label}
        className={`relative rounded-[6px] outline-offset-2 transition-[scale,opacity] duration-150 ${
          drag.isDragging ? "opacity-35" : faded ? "opacity-45" : ""
        } ${
          dropRing ||
          (meld.isStaged
            ? "outline-[3px] outline-turn outline-dashed"
            : outlined
              ? "outline-2 outline-white/80 outline-solid"
              : "")
        }`}
      >
        {content}
      </button>
    );
  }
  return (
    <div
      ref={drop.setNodeRef}
      role="img"
      data-glide={`meld-${meld.id}`}
      data-glide-as="scale"
      aria-label={label}
      // Someone else's meld still being laid down: dashed, like our own staged melds.
      className={`relative rounded-[6px] outline-offset-2 transition-[scale,opacity] duration-150 ${
        faded ? "opacity-45" : ""
      } ${dropRing || (meld.isStaged ? "outline-[3px] outline-turn outline-dashed" : "")}`}
    >
      {content}
    </div>
  );
}
