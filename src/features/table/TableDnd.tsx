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
import { type ReactNode, useState } from "react";
import type { CardId } from "../../../engine/cards";

const DROP_PREFIX = "drop:";
const MELD_PREFIX = "drop:meld:";
export const DROP_PILE = "drop:pile";
export const DROP_NEW_MELD = "drop:new";
export const dropIdForMeld = (meldId: string) => `${MELD_PREFIX}${meldId}`;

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
  renderOverlay: (cardIds: CardId[]) => ReactNode;
  onReorder: (activeId: CardId, overId: CardId) => void;
  onDropOnMeld: (meldId: string, cardIds: CardId[]) => void;
  onDropOnPile: (cardId: CardId) => void;
  onDropOnNewMeld: (cardIds: CardId[]) => void;
};

/** Drag and drop for the whole table: reorder the hand, or drop cards on a meld, the pile or a new meld. */
export function TableDnd(props: TableDndProps) {
  // A short threshold keeps taps as taps (select) and longer moves as drags.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const [dragged, setDragged] = useState<CardId[] | null>(null);

  const onDragStart = ({ active }: DragStartEvent) => setDragged(props.dragGroup(String(active.id)));

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const group = dragged ?? [String(active.id)];
    setDragged(null);
    if (!over) return;
    const target = String(over.id);
    if (target.startsWith(MELD_PREFIX)) props.onDropOnMeld(target.slice(MELD_PREFIX.length), group);
    else if (target === DROP_PILE) {
      if (group.length === 1) props.onDropOnPile(group[0] as CardId);
    } else if (target === DROP_NEW_MELD) props.onDropOnNewMeld(group);
    else if (target !== String(active.id)) props.onReorder(String(active.id), target);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragged(null)}
    >
      {props.children}
      <DragOverlay dropAnimation={null}>{dragged ? props.renderOverlay(dragged) : null}</DragOverlay>
    </DndContext>
  );
}

/** A table spot that accepts dropped cards. `dragging` is true while any card is in the air. */
export function useDropTarget(id: string, enabled: boolean) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: !enabled });
  const { active } = useDndContext();
  return { setNodeRef, isOver: enabled && isOver, dragging: enabled && active !== null };
}
