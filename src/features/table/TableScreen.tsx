import { type ReactNode, useEffect, useMemo, useRef } from "react";
import { isDirty, type Meld } from "../../../engine/melds";
import { otherTeam, type Seat } from "../../../engine/types";
import type { PlayerView } from "../../../engine/view";
import { t } from "../../i18n/pt-BR";
import { CardChip } from "../../ui/CardChip";
import { CenterStrip, type StatusAction } from "./CenterStrip";
import { HandGroupsBar } from "./HandGroupsBar";
import { HandView } from "./HandView";
import { detectHandGroups } from "./handGroups";
import { TeamPanel } from "./TeamPanel";
import type { MeldViewModel, SeatMeta, SeatViewModel, TableDraft } from "./types";
import { useHandOrder } from "./useHandOrder";
import type { TurnController } from "./useTurnController";

type TableScreenProps = {
  view: PlayerView;
  seats: SeatMeta[];
  controller: TurnController;
  lastEvent: string | null;
  onMenu: () => void;
  /** Another player's melds being laid down right now, shown dashed until sent. */
  draft?: TableDraft | null;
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
  draft = null,
}: TableScreenProps) {
  const seatModel = (seat: Seat): SeatViewModel => {
    const meta = seats[seat];
    return {
      seat,
      name: meta?.name ?? t.table.bot,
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
  // Melds already on the table when it opens shouldn't animate; anything laid later does.
  const onScreen = useRef(false);
  useEffect(() => {
    onScreen.current = true;
  }, []);
  const groups = useMemo(() => detectHandGroups(hand.cards), [hand.cards]);
  const activeName = seats[view.turn.seat]?.name ?? t.table.bot;
  const selectedCard = c.hand.find((card) => c.selectedIds.has(card.id));
  const drawnCard = c.hand.find((card) => card.id === c.drawnCardId) ?? null;
  const top = view.discardPile.at(-1) ?? null;
  const a = c.takeAnalysis;
  const actions: StatusAction[] = [];
  if (c.taking) {
    actions.push({ label: t.actions.cancel, onPress: c.cancelTake, icon: "close" });
    if (c.can.confirmTake)
      actions.push({ label: t.actions.confirmTake, onPress: c.confirmTake, primary: true });
  } else {
    if (c.can.undo) actions.push({ label: t.actions.undo, onPress: c.undo, icon: "undo" });
    if (c.can.redraw) actions.push({ label: t.actions.redraw, onPress: c.redraw, icon: "redraw" });
    if (c.can.goOut) actions.push({ label: t.actions.goOut, onPress: c.goOut, primary: true });
  }

  let detail: ReactNode = null;
  if (!c.isMyTurn) {
    detail = lastEvent;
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
  } else if (view.turn.phase === "play" && !c.taking) {
    detail = t.status.tookPile;
  }

  return (
    <main
      className="mx-auto flex h-dvh max-w-[520px] flex-col overflow-hidden pt-[max(4px,env(safe-area-inset-top))] pb-[max(6px,env(safe-area-inset-bottom))]"
      style={{
        background:
          "radial-gradient(ellipse at 50% 45%, var(--color-felt-700) 0%, var(--color-felt-800) 45%, var(--color-felt-900) 100%)",
      }}
    >
      <h1 className="sr-only">{t.appName}</h1>

      <TeamPanel
        animateNew={onScreen.current}
        side="them"
        score={view.scores[otherTeam(view.team)]}
        members={them}
        melds={
          draft?.team === otherTeam(view.team)
            ? toMeldModels(draft.melds, new Set(draft.newMeldIds))
            : toMeldModels(view.melds[otherTeam(view.team)])
        }
      />

      <CenterStrip
        stockCount={view.stockCount}
        discardPile={view.discardPile}
        locked={view.discardPileLocked}
        taking={c.taking}
        isMyTurn={c.isMyTurn}
        waitingFor={t.table.waitingFor(activeName)}
        detail={detail}
        hint={c.isMyTurn && c.hint ? c.hint : null}
        error={c.error}
        actions={actions}
        stock={{ enabled: c.can.draw, onPress: c.draw, label: t.table.stockButton(view.stockCount) }}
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
        melds={
          draft?.team === view.team
            ? toMeldModels(draft.melds, new Set(draft.newMeldIds))
            : toMeldModels(c.ourMelds, c.stagedMeldIds)
        }
        // Taps add selected cards, or take back a meld staged this turn.
        onMeldPress={c.can.extend || c.stagedMeldIds.size > 0 ? c.pressMeld : undefined}
        extendable={c.can.extend}
        onNewMeld={c.can.layDown ? c.layDownSelected : undefined}
      />

      <div
        className={`mx-1.5 rounded-2xl border-2 pb-1 ${c.isMyTurn ? "border-turn bg-turn/8" : "border-transparent"}`}
      >
        <HandGroupsBar
          groups={groups}
          openingNeed={view.opened[view.team] ? null : view.openingMinimum[view.team]}
          onSelectGroup={c.selectCards}
          onOrganize={hand.organize}
          onMenu={onMenu}
          canSelect={c.isMyTurn}
        />
        <HandView
          cards={hand.cards}
          groups={groups}
          selectedIds={c.selectedIds}
          onToggle={c.toggleCard}
          onReorder={hand.reorder}
          pileCardId={c.pileCardId}
          newCardId={c.drawnCardId}
          disabled={!c.isMyTurn}
        />
      </div>
    </main>
  );
}
