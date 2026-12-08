import {
  type CollisionDetection,
  closestCenter,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  PointerSensor,
  pointerWithin,
  useDndContext,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { createContext, type ReactNode, useContext, useState } from "react";
import type { CardId } from "../../../engine/cards";

const DROP_PREFIX = "drop:";
const MELD_PREFIX = "drop:meld:";
export const DROP_PILE = "drop:pile";
export const DROP_NEW_MELD = "drop:new";
/** The hand, as a target for melds staged this turn being dragged back. */
export const DROP_HAND = "drop:hand";
/** Strip on the right edge of the hand that discards the dragged card. */
export const DROP_DISCARD = "drop:discard";
/** Drag ids of melds staged this turn (as opposed to hand cards). */
export const STAGED_DRAG_PREFIX = "staged:";
export const dropIdForMeld = (meldId: string) => `${MELD_PREFIX}${meldId}`;
export const meldIdFromDropId = (id: string) =>
  id.startsWith(MELD_PREFIX) ? id.slice(MELD_PREFIX.length) : null;

/**
 * Table drop targets (melds, pile, new-meld slot) win when the finger is over them;
 * otherwise the drag is a reorder inside the hand.
 */
const collision: CollisionDetection = (args) => {
  const isTarget = (id: unknown) => String(id).startsWith(DROP_PREFIX);
  const hits = pointerWithin({
    ...args,
    droppableContainers: args.droppableContainers.filter((c) => isTarget(c.id)),
  });
  if (hits.length > 0) return hits;
  return closestCenter({
    ...args,
    droppableContainers: args.droppableContainers.filter((c) => !isTarget(c.id)),
  });
};

type TableDndProps = {
  children: ReactNode;
  /** Cards that move together when `cardId` is dragged (the selection, if it's part of it). */
  dragGroup: (cardId: CardId) => CardId[];
  /** `overId`: the drop target under the finger right now (lets the dragged card react to it). */
  renderOverlay: (cardIds: CardId[], overId: string | null) => ReactNode;
  /** Whether a drop target takes these cards; only those light up while dragging. */
  accepts: (targetId: string, cardIds: CardId[]) => boolean;
  /** `group`: every card being moved (the selection, when the dragged card is part of it). */
  onReorder: (activeId: CardId, overId: CardId, group: CardId[]) => void;
  onDropOnMeld: (meldId: string, cardIds: CardId[]) => void;
  onDropOnPile: (cardId: CardId) => void;
  /** A card released on the discard bar above the hand (it decides whether it was armed). */
  onDropOnDiscardBar: (cardId: CardId) => void;
  onDropOnNewMeld: (cardIds: CardId[]) => void;
  /** A meld staged this turn was dragged back onto the hand. */
  onReturnMeld: (meldId: string) => void;
};

type DragState = { dragged: CardId[] | null; accepts: TableDndProps["accepts"] };
const DragStateContext = createContext<DragState>({ dragged: null, accepts: () => false });

/** Drag and drop for the whole table: reorder the hand, or drop cards on a meld, the pile or a new meld. */
export function TableDnd(props: TableDndProps) {
  // Drags start after holding a card for a moment: a quick sideways move is a swipe that
  // selects cards (see HandView), and a tap stays a tap.
  const sensors = useSensors(
    // Press and move a little: the card is dragged right away. (Holding still first selects
    // cards instead; see HandView.)
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  );
  const [dragged, setDragged] = useState<CardId[] | null>(null);

  const [overId, setOverId] = useState<string | null>(null);
  const onDragStart = ({ active }: DragStartEvent) => setDragged(props.dragGroup(String(active.id)));

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const group = dragged ?? [String(active.id)];
    setDragged(null);
    setOverId(null);
    if (!over) return;
    const target = String(over.id);
    if (String(active.id).startsWith(STAGED_DRAG_PREFIX)) {
      if (target === DROP_HAND) props.onReturnMeld(String(active.id).slice(STAGED_DRAG_PREFIX.length));
      return;
    }
    if (target.startsWith(MELD_PREFIX)) props.onDropOnMeld(target.slice(MELD_PREFIX.length), group);
    else if (target === DROP_DISCARD) {
      if (group.length === 1) props.onDropOnDiscardBar(group[0] as CardId);
    } else if (target === DROP_PILE) {
      if (group.length === 1) props.onDropOnPile(group[0] as CardId);
    } else if (target === DROP_NEW_MELD) props.onDropOnNewMeld(group);
    else if (target !== String(active.id)) props.onReorder(String(active.id), target, group);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={({ over }) => setOverId(over ? String(over.id) : null)}
      onDragCancel={() => {
        setDragged(null);
        setOverId(null);
      }}
    >
      <DragStateContext value={{ dragged, accepts: props.accepts }}>{props.children}</DragStateContext>
      <DragOverlay dropAnimation={null}>{dragged ? props.renderOverlay(dragged, overId) : null}</DragOverlay>
    </DndContext>
  );
}

/** Drops a drag that dnd-kit is about to start (or has started): its pointer sensor cancels on Esc. */
export function cancelPendingDrag() {
  document.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", key: "Escape", bubbles: true }));
}

/**
 * A table spot that accepts dropped cards. `dragging`: cards are in the air; `fits`: this spot
 * takes them; `isOver`: the finger is over it and it takes them.
 */
export function useDropTarget(id: string, enabled: boolean) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: !enabled });
  const { active } = useDndContext();
  const { dragged, accepts } = useContext(DragStateContext);
  const dragging = enabled && active !== null;
  const fits = dragging && dragged !== null && accepts(id, dragged);
  return { setNodeRef, isOver: fits && isOver, dragging, fits };
}

/** Cards currently being dragged (empty when nothing is). */
export function useDraggedIds(): readonly CardId[] {
  return useContext(DragStateContext).dragged ?? [];
}
