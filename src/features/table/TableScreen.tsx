import { useMemo } from "react";
import { isDirty, type Meld } from "../../../engine/melds";
import { otherTeam, type Seat } from "../../../engine/types";
import type { PlayerView } from "../../../engine/view";
import { t } from "../../i18n/pt-BR";
import { ActionBar } from "./ActionBar";
import { HandView } from "./HandView";
import { PileView } from "./PileView";
import { ScoreChip } from "./ScoreChip";
import { SeatBadge } from "./SeatBadge";
import { sortHand } from "./sortHand";
import { TeamMelds } from "./TeamMelds";
import type { MeldViewModel, SeatMeta, SeatViewModel } from "./types";
import type { TurnController } from "./useTurnController";

type TableScreenProps = {
  view: PlayerView;
  seats: SeatMeta[];
  controller: TurnController;
  lastEvent: string | null;
  onMenu: () => void;
};

const toMeldModels = (melds: Meld[], staged?: ReadonlySet<string>): MeldViewModel[] =>
  melds.map((m) => ({
    id: m.id,
    cards: m.slots.map((s) => s.card),
    isDirty: isDirty(m),
    isStaged: staged?.has(m.id),
  }));

export function TableScreen({ view, seats, controller, lastEvent, onMenu }: TableScreenProps) {
  const seatModel = (seat: Seat): SeatViewModel => {
    const meta = seats[seat];
    return {
      name: meta?.name ?? t.table.bot,
      isBot: meta?.isBot ?? true,
      takenOver: meta?.takenOver ?? false,
      team: seat % 2 === view.seat % 2 ? "us" : "them",
      handCount: view.handCounts[seat],
      isActive: view.status === "playing" && view.turn.seat === seat,
    };
  };
  // Clockwise from me (bottom): next player on the left, partner on top, previous on the right.
  const left = ((view.seat + 1) % 4) as Seat;
  const partner = ((view.seat + 2) % 4) as Seat;
  const right = ((view.seat + 3) % 4) as Seat;

  const hand = useMemo(() => sortHand(controller.hand), [controller.hand]);
  const activeName =
    view.turn.seat === view.seat ? t.table.yourTurn : (seats[view.turn.seat]?.name ?? t.table.bot);
  const canTapMelds = controller.isMyTurn && controller.selectedIds.size > 0;

  return (
    <main
      className="mx-auto flex h-dvh max-w-[520px] flex-col overflow-hidden pt-[env(safe-area-inset-top)]"
      style={{
        background:
          "radial-gradient(ellipse at 50% 45%, var(--color-felt-700) 0%, var(--color-felt-800) 45%, var(--color-felt-900) 100%)",
      }}
    >
      <h1 className="sr-only">{t.appName}</h1>

      <header className="grid grid-cols-[1fr_auto_1fr] items-center px-2 pt-2">
        <button
          type="button"
          aria-label={t.table.menu}
          onClick={onMenu}
          className="grid size-12 place-items-center rounded-xl bg-felt-950/60"
        >
          <MenuIcon />
        </button>
        <SeatBadge seat={seatModel(partner)} layout="horizontal" />
        <div className="flex justify-end">
          <ScoreChip side="them" score={view.scores[otherTeam(view.team)]} />
        </div>
      </header>

      <TeamMelds side="them" melds={toMeldModels(view.melds[otherTeam(view.team)])} />

      <div className="grid grid-cols-[auto_1fr_auto] items-center border-y border-felt-line/60 bg-felt-950/25 px-1 py-1.5">
        <SeatBadge seat={seatModel(left)} />
        <PileView stockCount={view.stockCount} discardPile={view.discardPile} />
        <SeatBadge seat={seatModel(right)} />
      </div>

      <TeamMelds
        side="us"
        melds={toMeldModels(controller.ourMelds, controller.stagedMeldIds)}
        onMeldPress={canTapMelds ? controller.pressMeld : undefined}
      />

      <div className="flex items-center justify-between gap-2 px-3 pt-1">
        <ScoreChip side="us" score={view.scores[view.team]} />
        <p aria-live="polite" className="min-w-0 flex-1 truncate text-right text-[15px] text-white/80">
          {controller.isMyTurn ? "" : lastEvent}
        </p>
        <span
          className={`shrink-0 rounded-full px-3 py-0.5 text-[17px] font-extrabold ${
            controller.isMyTurn ? "bg-turn text-ink-black" : "bg-felt-950/70 text-white"
          }`}
        >
          {controller.isMyTurn ? t.table.yourTurn : t.table.waitingFor(activeName)}
        </span>
      </div>

      <HandView
        cards={hand}
        selectedIds={controller.selectedIds}
        onToggle={controller.toggleCard}
        pileCardId={controller.pileCardId}
        disabled={!controller.isMyTurn}
      />

      <ActionBar
        hint={controller.isMyTurn ? controller.hint : (lastEvent ?? "")}
        error={controller.error}
        buttons={controller.buttons}
        extraButton={controller.extraButton}
      />
    </main>
  );
}

function MenuIcon() {
  return (
    <svg
      aria-hidden="true"
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
    >
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}
