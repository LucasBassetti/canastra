import { arrayMove } from "@dnd-kit/sortable";
import { type ReactNode, useEffect, useMemo, useRef } from "react";
import type { Card, CardId } from "../../../engine/cards";
import { isDirty, type Meld } from "../../../engine/melds";
import { otherTeam, type Seat } from "../../../engine/types";
import type { PlayerView } from "../../../engine/view";
import { t } from "../../i18n/pt-BR";
import { CardChip } from "../../ui/CardChip";
import { PlayingCard } from "../../ui/PlayingCard";
import { CenterStrip, type StatusAction } from "./CenterStrip";
import { FlightLayer } from "./FlightLayer";
import { Glide } from "./Glide";
import { HandGroupsBar } from "./HandGroupsBar";
import { HandView } from "./HandView";
import { detectHandGroups } from "./handGroups";
import {
  DROP_DISCARD,
  DROP_HAND,
  DROP_NEW_MELD,
  DROP_PILE,
  meldIdFromDropId,
  STAGED_DRAG_PREFIX,
  TableDnd,
} from "./TableDnd";
import { TeamPanel } from "./TeamPanel";
import type { MeldViewModel, SeatMeta, SeatViewModel, TableDraft, TeamSide } from "./types";
import { useHandOrder } from "./useHandOrder";
import { useTableZoom } from "./useTableZoom";
import type { TurnController } from "./useTurnController";

type TableScreenProps = {
  view: PlayerView;
  seats: SeatMeta[];
  controller: TurnController;
  lastEvent: string | null;
  onMenu: () => void;
  microphone?: ReactNode;
  speaking?: ReadonlySet<number>;
  /** Another player's melds being laid down right now, shown dashed until sent. */
  draft?: TableDraft | null;
  /** The table enlarges the melds that matter by itself (menu option). */
  autoZoom?: boolean;
};

const toMeldModels = (melds: Meld[], staged?: ReadonlySet<string>): MeldViewModel[] =>
  melds.map((m) => ({
    id: m.id,
    cards: m.slots.map((s) => s.card),
    isDirty: isDirty(m),
    isStaged: staged?.has(m.id),
  }));

export function TableScreen({
  view,
  seats,
  controller: c,
  lastEvent,
  onMenu,
  microphone,
  speaking,
  draft = null,
  autoZoom = false,
}: TableScreenProps) {
  const seatModel = (seat: Seat): SeatViewModel => {
    const meta = seats[seat];
    return {
      seat,
      name: meta?.name ?? t.table.bot,
      speaking: speaking?.has(seat),
      isMe: seat === view.seat,
      isBot: meta?.isBot ?? true,
      takenOver: meta?.takenOver ?? false,
      team: seat % 2 === view.seat % 2 ? "us" : "them",
      handCount: view.handCounts[seat],
      isActive: view.status === "playing" && view.turn.seat === seat,
    };
  };
  // Next player first (they play right after me), then the other opponent.
  const them = [((view.seat + 1) % 4) as Seat, ((view.seat + 3) % 4) as Seat].map(seatModel);
  const us = [((view.seat + 2) % 4) as Seat, view.seat].map(seatModel);

  const hand = useHandOrder(c.hand, view.roundNumber);
  // Set by the discard target once a card has rested on it long enough (see HandGroupsBar).
  const discardArmed = useRef(false);
  // Cards can be dropped on our melds while laying down (or building a take), and on the pile to discard.
  const canDrop = c.isMyTurn && !c.busy && (view.turn.phase === "play" || c.taking);
  const stagedMeldCards = (id: string) =>
    c.ourMelds.find((m) => `${STAGED_DRAG_PREFIX}${m.id}` === id)?.slots.map((s) => s.card) ?? [];
  const dragGroup = (id: CardId) =>
    id.startsWith(STAGED_DRAG_PREFIX)
      ? stagedMeldCards(id).map((card) => card.id)
      : c.selectedIds.has(id) && c.selectedIds.size > 1
        ? hand.cards.filter((card) => c.selectedIds.has(card.id)).map((card) => card.id)
        : [id];
  // Melds already on the table when it opens shouldn't animate; anything laid later does.
  const onScreen = useRef(false);
  useEffect(() => {
    onScreen.current = true;
  }, []);
  const groups = useMemo(() => detectHandGroups(hand.cards), [hand.cards]);
  const activeName = seats[view.turn.seat]?.name ?? t.table.bot;
  const selectedCard = c.hand.find((card) => c.selectedIds.has(card.id));
  // From the whole hand: the card may already be in a meld that isn't confirmed yet.
  const drawnCard = view.hand.find((card) => card.id === c.drawnCardId) ?? null;
  const top = view.discardPile.at(-1) ?? null;
  const a = c.takeAnalysis;
  const actions: StatusAction[] = [];
  if (c.taking) {
    // Labeled, not just an ✕: backing out of a take (and drawing instead) must be easy to find.
    actions.push({ label: t.actions.cancel, onPress: c.cancelTake, icon: "close", labeled: true });
    // Always shown while taking, so the button doesn't jump in and out; greyed until the take is legal.
    actions.push({
      label: t.actions.confirmTake,
      onPress: c.confirmTake,
      primary: true,
      disabled: !c.can.confirmTake,
    });
  } else {
    if (c.can.goOut) actions.push({ label: t.actions.goOut, onPress: c.goOut, primary: true });
  }

  let detail: ReactNode = null;
  if (!c.isMyTurn) {
    detail = lastEvent;
  } else if (c.opening) {
    detail = <OpeningProgress laid={c.opening.laid} need={c.opening.need} />;
  } else if (c.taking) {
    detail = t.status.takingPile(view.discardPile.length);
  } else if (view.turn.phase === "draw" && !c.taking) {
    if (a.kind === "locked") detail = t.status.pileLocked;
    else if (a.kind === "blocked") detail = t.status.pileBlocked;
    else if (a.kind === "empty" || top === null) detail = t.status.drawPrompt;
    else
      detail = (
        <>
          <CardChip card={top} />{" "}
          {a.kind === "fits"
            ? t.status.pileFits
            : a.kind === "needsPoints"
              ? t.status.pileMissing(a.need - a.have)
              : t.status.pileNoFit}
        </>
      );
  } else if (drawnCard) {
    detail = (
      <>
        {t.status.drew} <CardChip card={drawnCard} />
      </>
    );
  } else if (view.turn.phase === "play" && view.turn.drawnCardId === null && !c.taking) {
    detail = t.status.tookPile;
  }

  const theirMelds =
    draft?.team === otherTeam(view.team)
      ? toMeldModels(draft.melds, new Set(draft.newMeldIds))
      : toMeldModels(view.melds[otherTeam(view.team)]);
  const ourMelds =
    draft?.team === view.team
      ? toMeldModels(draft.melds, new Set(draft.newMeldIds))
      : toMeldModels(c.ourMelds, c.stagedMeldIds);
  // Only the side with fewer cards on the table gets a guaranteed readable size: reserving room
  // for both pushed the hand off the bottom of the screen when both sides were crowded.
  const cardsOn = (melds: MeldViewModel[]) => melds.reduce((n, m) => n + m.cards.length, 0);
  const usKeepsReadable = cardsOn(ourMelds) <= cardsOn(theirMelds);

  const table = useRef<HTMLElement>(null);
  const playing = c.isMyTurn && view.turn.phase === "play";
  const zoom = useTableZoom({
    auto: autoZoom,
    isMyTurn: c.isMyTurn,
    playing,
    taking: c.taking,
    tookPile: playing && view.turn.drawnCardId === null,
    laidDown: c.can.undo,
    selectedCount: c.selectedIds.size,
    selectionKey: [...c.selectedIds].join(),
    selectionPlays: c.fittingMeldIds.size > 0 || c.can.layDown,
    weHaveMelds: ourMelds.length > 0,
    theyHaveMelds: theirMelds.length > 0,
    roundNumber: view.roundNumber,
  });
  const layoutKey = `${zoom.side}`;
  const zoomFor = (side: TeamSide) => ({
    zoom: zoom.side === null ? ("none" as const) : zoom.side === side ? ("in" as const) : ("out" as const),
    onZoom: () => zoom.toggle(side),
    layoutKey,
  });

  return (
    <TableDnd
      dragGroup={dragGroup}
      accepts={(targetId, ids) => {
        if (targetId === DROP_HAND) return true;
        if (!canDrop) return false;
        if (targetId === DROP_PILE || targetId === DROP_DISCARD)
          return ids.length === 1 && view.turn.phase === "play" && !c.taking;
        if (targetId === DROP_NEW_MELD) return c.formsMeld(ids);
        const meldId = meldIdFromDropId(targetId);
        return meldId !== null && c.fitsMeld(meldId, ids);
      }}
      renderOverlay={(ids, overId) => (
        <DraggedCards
          overDiscard={overId === DROP_DISCARD}
          cards={[...hand.cards, ...c.ourMelds.flatMap((m) => m.slots.map((s) => s.card))].filter(
            (card, i, all) => ids.includes(card.id) && all.findIndex((x) => x.id === card.id) === i,
          )}
        />
      )}
      onReorder={(activeId, overId, group) => {
        const ids = hand.cards.map((card) => card.id);
        if (!ids.includes(overId)) return;
        if (group.length <= 1) {
          hand.reorder(arrayMove(ids, ids.indexOf(activeId), ids.indexOf(overId)));
          return;
        }
        hand.reorder(moveGroup(ids, group, activeId, overId));
      }}
      onDropOnMeld={(meldId, ids) => {
        if (canDrop) c.addCardsToMeld(meldId, ids);
      }}
      onDropOnPile={(id) => c.discardCard(id)}
      onDropOnDiscardBar={(id) => {
        if (discardArmed.current) c.discardCard(id);
      }}
      onDropOnNewMeld={(ids) => c.layDownCards(ids)}
      onReturnMeld={(meldId) => c.takeBackMeld(meldId)}
    >
      <main
        ref={table}
        className="mx-auto flex h-dvh max-w-[520px] flex-col justify-between overflow-hidden pt-[max(4px,env(safe-area-inset-top))] pb-[max(6px,env(safe-area-inset-bottom))] [--hand-card-w:min(66px,calc((100vw-40px)/5.9))]"
        style={{
          background:
            "radial-gradient(ellipse at 50% 45%, var(--color-felt-700) 0%, var(--color-felt-800) 45%, var(--color-felt-900) 100%)",
        }}
      >
        <Glide root={table} layoutKey={layoutKey} />
        <h1 className="sr-only">{t.appName}</h1>
        <FlightLayer log={view.log} mySeat={view.seat} drawnCardId={view.turn.drawnCardId} hand={view.hand} />

        <TeamPanel
          animateNew={onScreen.current}
          side="them"
          score={view.scores[otherTeam(view.team)]}
          members={them}
          melds={theirMelds}
          keepReadable={!usKeepsReadable}
          {...zoomFor("them")}
        />

        <CenterStrip
          slim={zoom.side !== null}
          stockCount={view.stockCount}
          discardPile={view.discardPile}
          locked={view.discardPileLocked}
          taking={c.taking}
          isMyTurn={c.isMyTurn}
          pileFits={c.can.takePile}
          pileDroppable={c.isMyTurn && !c.busy && view.turn.phase === "play" && !c.taking}
          waitingFor={activeName}
          detail={detail}
          hint={c.isMyTurn && c.hint ? c.hint : null}
          error={c.error}
          errorCount={c.errorCount}
          statusKey={`${view.roundNumber}-${view.log.at(-1)?.seq ?? 0}-${view.turn.seat}-${view.turn.phase}-${c.taking}-${c.selectedIds.size > 0}`}
          actions={actions}
          stock={
            c.can.endRound
              ? // Stock empty on our turn: tapping it ends the round.
                { enabled: true, onPress: c.endRound, label: t.actions.endRound }
              : { enabled: c.can.draw, onPress: c.draw, label: t.table.stockButton(view.stockCount) }
          }
          pile={
            c.can.discard && selectedCard
              ? {
                  enabled: true,
                  onPress: c.discardSelected,
                  label: t.table.discardButton(t.cardName(selectedCard.rank, selectedCard.suit)),
                }
              : {
                  enabled: c.can.takePile,
                  onPress: c.startTakePile,
                  label: t.table.takePileButton(view.discardPile.length),
                }
          }
        />

        <TeamPanel
          animateNew={onScreen.current}
          side="us"
          score={view.scores[view.team]}
          members={us}
          melds={ourMelds}
          keepReadable={usKeepsReadable}
          {...zoomFor("us")}
          // Taps add selected cards, or take back a meld staged this turn.
          onMeldPress={c.can.extend || c.stagedMeldIds.size > 0 ? c.pressMeld : undefined}
          fittingMeldIds={c.can.extend ? c.fittingMeldIds : null}
          droppable={canDrop}
          onNewMeld={c.can.layDown ? c.layDownSelected : undefined}
        />

        <div
          className={`relative mx-1.5 rounded-2xl border-2 pb-1 ${c.isMyTurn ? "border-turn bg-turn/8" : "border-transparent"}`}
        >
          <HandGroupsBar
            microphone={microphone}
            groups={groups}
            openingNeed={view.opened[view.team] ? null : view.openingMinimum[view.team]}
            laidPoints={c.opening?.laid ?? null}
            maxPoints={c.opening ? null : c.maxOpening}
            onSelectGroup={c.selectCards}
            onOrganize={hand.organize}
            onDiscard={c.discardSelected}
            canDiscard={c.can.discard}
            discardDropEnabled={canDrop && view.turn.phase === "play" && !c.taking}
            discardArmed={discardArmed}
            onMenu={onMenu}
            onUndo={c.can.undo ? c.undo : undefined}
            canSelect={c.isMyTurn}
          />
          <HandView
            cards={hand.cards}
            groups={groups}
            selectedIds={c.selectedIds}
            onToggle={c.toggleCard}
            onSwipeSelect={c.selectCards}
            pileCardId={c.pileCardId}
            newCardId={c.drawnCardId}
            disabled={!c.isMyTurn}
          />
        </div>
      </main>
    </TableDnd>
  );
}

/** What follows the finger while dragging: the card, with a count when a group moves. */
function DraggedCards({ cards, overDiscard = false }: { cards: Card[]; overDiscard?: boolean }) {
  if (cards.length === 0) return null;
  // Several cards travel as a tight fan, like a hand of cards picked up together (up to 5
  // shown); the badge says how many.
  const shown = cards.slice(0, 5);
  const mid = (shown.length - 1) / 2;
  return (
    // Over the discard target the card shrinks and tips toward it, as if dropping into the bin.
    <div
      className={`relative transition-[scale,rotate,opacity] duration-200 ease-out [--hand-card-w:min(66px,calc((100vw-40px)/5.9))] ${
        overDiscard ? "scale-[0.62] rotate-[14deg] opacity-90" : "card-pickup"
      }`}
    >
      <div className="relative flex drop-shadow-[0_14px_20px_rgb(0_0_0/0.5)]">
        {shown.map((card, i) => (
          <div
            key={card.id}
            className={i === 0 ? "" : "-ml-[calc(var(--hand-card-w)*0.62)]"}
            style={{
              rotate: `${(i - mid) * 5 - (shown.length === 1 ? 4 : 0)}deg`,
              translate: `0 ${Math.abs(i - mid) * 3}px`,
              transformOrigin: "50% 120%",
            }}
          >
            <PlayingCard card={card} size="hand" selected />
          </div>
        ))}
      </div>
      {cards.length > 1 && (
        <span className="absolute -top-3 -right-3 grid size-8 place-items-center rounded-full border-2 border-felt-950 bg-turn text-[16px] font-extrabold text-ink-black shadow-[0_2px_6px_rgb(0_0_0/0.4)]">
          {cards.length}
        </span>
      )}
    </div>
  );
}

/**
 * Moves the cards of `group` together to where `activeId` was dropped (next to `overId`),
 * keeping their order: dropping right of where they started puts them after the target card,
 * left of it puts them before.
 */
export function moveGroup(ids: CardId[], group: CardId[], activeId: CardId, overId: CardId): CardId[] {
  const moving = ids.filter((id) => group.includes(id));
  if (moving.includes(overId)) return ids;
  const rest = ids.filter((id) => !group.includes(id));
  const after = ids.indexOf(overId) > ids.indexOf(activeId);
  const at = rest.indexOf(overId) + (after ? 1 : 0);
  return [...rest.slice(0, at), ...moving, ...rest.slice(at)];
}

/** Opening points laid down this turn: yellow while short, green with a check once reached. */
function OpeningProgress({ laid, need }: { laid: number; need: number }) {
  const reached = laid >= need;
  return (
    <span
      role="img"
      aria-label={t.table.openingProgressLabel(laid, need)}
      className="flex flex-col items-center"
    >
      <span className="text-[12px] font-bold tracking-wide text-white/60 uppercase">
        {t.status.openingCaption}
      </span>
      <span
        className={`inline-flex items-center gap-1 text-[20px] leading-tight font-extrabold tabular-nums ${reached ? "text-[#4ade80]" : "text-turn"}`}
      >
        {reached && (
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 12.5 10 17.5 19 7" />
          </svg>
        )}
        {t.status.opening(laid, need)}
      </span>
    </span>
  );
}
