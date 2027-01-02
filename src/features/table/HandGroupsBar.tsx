import { type MutableRefObject, type ReactNode, useEffect, useState } from "react";
import type { CardId } from "../../../engine/cards";
import { t } from "../../i18n/pt-BR";
import { GROUP_COLORS } from "./HandView";
import type { HandGroup } from "./handGroups";
import { DROP_DISCARD, useDropTarget } from "./TableDnd";

type HandGroupsBarProps = {
  groups: HandGroup[];
  microphone?: ReactNode;
  /** Opening minimum still to reach, or null once the team has opened. */
  openingNeed: number | null;
  /** Points laid down this turn toward the opening; shown instead of the hand's total while set. */
  laidPoints?: number | null;
  /** The most this hand can open with; shown raised beside the total when it's more than that. */
  maxPoints?: number | null;
  onSelectGroup: (ids: CardId[]) => void;
  onOrganize: () => void;
  /** One card selected and it can go to the pile now: the sort button turns into a trash button. */
  onDiscard?: () => void;
  canDiscard?: boolean;
  /** While a single discardable card is held, the sort button turns into a discard target. */
  discardDropEnabled?: boolean;
  /** Set once the held card has rested on the target long enough to count. */
  discardArmed?: MutableRefObject<boolean>;
  onMenu: () => void;
  /** Takes back the last play staged this turn (shown only when there's one). */
  onUndo?: () => void;
  canSelect: boolean;
};

/** One-line summary of the melds lined up in the hand, plus opening progress and "Organizar". */
export function HandGroupsBar({
  groups,
  microphone,
  openingNeed,
  laidPoints = null,
  maxPoints = null,
  onSelectGroup,
  onOrganize,
  onDiscard,
  canDiscard = false,
  discardDropEnabled = false,
  discardArmed,
  onMenu,
  onUndo,
  canSelect,
}: HandGroupsBarProps) {
  const total = laidPoints ?? groups.reduce((sum, g) => sum + g.points, 0);
  const reached = openingNeed !== null && total >= openingNeed;
  const more = maxPoints !== null && maxPoints > total ? maxPoints : null;

  const sortButton = (
    <button
      type="button"
      onClick={onOrganize}
      aria-label={t.table.organize}
      title={t.table.organize}
      className="grid size-10 shrink-0 place-items-center rounded-full bg-felt-950/60 text-white/90 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] transition-[scale] duration-150 active:scale-[0.96]"
    >
      <SortIcon />
    </button>
  );
  // With one card selected, the same spot is a trash button: tap the card, then tap here.
  const idleButton =
    canDiscard && onDiscard ? (
      <button
        type="button"
        onClick={onDiscard}
        aria-label={t.table.discardSelected}
        title={t.table.discardSelected}
        className="discard-appear grid size-10 shrink-0 place-items-center rounded-full bg-turn text-ink-black shadow-[0_0_0_3px_rgb(250_204_21/0.3)] transition-[scale] duration-150 active:scale-[0.96]"
      >
        <TrashIcon />
      </button>
    ) : (
      sortButton
    );

  return (
    <div className="flex items-center gap-1 px-1 pt-1.5 max-[359px]:gap-0.5 max-[359px]:[&>button]:size-9">
      <button
        type="button"
        onClick={onMenu}
        aria-label={t.table.menu}
        title={t.table.menu}
        className="grid size-10 shrink-0 place-items-center rounded-full bg-felt-950/60 text-white/90 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]"
      >
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
      {microphone}
      {onUndo && (
        // Brings cards back to the hand. On the menu's side, away from the trash button.
        <button
          type="button"
          onClick={onUndo}
          aria-label={t.actions.undo}
          title={t.actions.undo}
          className="discard-appear grid size-10 shrink-0 place-items-center rounded-full bg-felt-950/60 text-white shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.45)] transition-[scale] duration-150 active:scale-[0.96]"
        >
          <svg
            aria-hidden="true"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
          </svg>
        </button>
      )}
      {/* overflow-hidden keeps the pill inside its column; the group list scrolls on its own. */}
      <div className="flex h-10 min-w-0 flex-1 items-center overflow-hidden rounded-full bg-felt-950/60 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
        <div className="flex h-full min-w-0 flex-1 items-center overflow-x-auto pl-[7px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {groups.length === 0 ? (
            <span className="truncate text-[14px] text-white/55">{t.table.noHandMelds}</span>
          ) : (
            groups.map((g, i) => (
              <button
                key={g.cards.map((c) => c.id).join()}
                type="button"
                disabled={!canSelect}
                aria-label={t.table.groupLabel(g.points)}
                onClick={() => onSelectGroup(g.cards.map((c) => c.id))}
                className="grid h-full w-8 min-w-[25px] place-items-center px-[1px] text-[16px] font-bold tabular-nums disabled:cursor-default"
              >
                <span className="flex flex-col items-center gap-[3px] leading-[18px]">
                  <span
                    aria-hidden="true"
                    className="h-[3px] w-[18px] rounded-full"
                    style={{ background: GROUP_COLORS[i % GROUP_COLORS.length] }}
                  />
                  {g.points}
                </span>
              </button>
            ))
          )}
        </div>
        {openingNeed !== null && groups.length > 0 && (
          <span aria-hidden="true" className="mx-[2px] h-5 w-px shrink-0 bg-white/20" />
        )}
        {openingNeed !== null && (
          <span
            role="img"
            aria-label={t.table.openingProgressLabel(total, openingNeed, more)}
            className="flex shrink-0 items-center pr-2.5 pl-[3px] text-[16px] tracking-tight font-extrabold tabular-nums"
          >
            {/* Yellow while short of the minimum, green once it's reached. */}
            <span className={reached ? "text-[#4ade80]" : "text-turn"}>{total}</span>
            {more !== null && (
              // Raised beside the total: what it can grow to. Green when that already opens.
              <span
                className={`relative -top-1.5 mx-px text-[11px] leading-none font-bold ${more >= openingNeed ? "text-[#4ade80]" : "text-white/65"}`}
              >
                {more}
              </span>
            )}
            <span className="font-semibold text-white/60">/{openingNeed}</span>
          </span>
        )}
      </div>
      {discardDropEnabled ? <DiscardTarget armed={discardArmed}>{idleButton}</DiscardTarget> : idleButton}
    </div>
  );
}

/** Three cards rising left to right, with an arrow under them: "put in order". */
function SortIcon() {
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    >
      <rect x="2.5" y="9" width="5" height="8" rx="1" />
      <rect x="9.5" y="6" width="5" height="11" rx="1" />
      <rect x="16.5" y="3" width="5" height="14" rx="1" />
      <path d="M3 21h17m-3-2.5L20 21l-3 2.5" strokeLinecap="round" />
    </svg>
  );
}

/** A trash can whose lid tips open when `open` (the held card is ready to drop in). */
function TrashIcon({ open = false }: { open?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      overflow="visible"
    >
      <g
        className="transition-transform duration-200 ease-out [transform-box:fill-box]"
        style={{ transformOrigin: "100% 100%", transform: open ? "rotate(28deg) translateY(-1px)" : "none" }}
      >
        <path d="M4 7h16M9 7V4h6v3" />
      </g>
      <path d="M6 7l1 13h10l1-13M10 11v6M14 11v6" />
    </svg>
  );
}

/** How long a held card must rest on the discard target before letting go discards it. */
const ARM_MS = 250;

/**
 * The sort button's spot, which becomes the discard target while a card is held. It counts only
 * after the card rests on it for ARM_MS: the circle fills up and turns yellow; letting go
 * earlier puts the card back.
 */
function DiscardTarget({ armed, children }: { armed?: MutableRefObject<boolean>; children: ReactNode }) {
  const drop = useDropTarget(DROP_DISCARD, true);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!armed) return;
    if (!drop.isOver) {
      setReady(false);
      armed.current = false;
      return;
    }
    const timer = setTimeout(() => {
      setReady(true);
      armed.current = true;
      // A light tap on phones that support it (Android): the drop is armed.
      navigator.vibrate?.(12);
    }, ARM_MS);
    return () => clearTimeout(timer);
  }, [drop.isOver, armed]);

  if (!drop.fits) return <>{children}</>;
  return (
    // The drop area keeps its full size from the start (dnd-kit measures it on mount); only the
    // circle inside animates in.
    <div ref={drop.setNodeRef} className="relative size-12 shrink-0">
      {/* Three layers so each animation has its own element: grow in, then breathe or pop. */}
      <span className="discard-appear block size-12">
        <div
          role="img"
          aria-label={ready ? t.table.releaseToDiscard : t.table.holdToDiscard}
          className={`relative grid size-12 place-items-center overflow-hidden rounded-full border-2 border-dashed bg-felt-950 transition-[border-color,color] duration-150 ${
            ready
              ? "discard-armed border-turn text-ink-black"
              : drop.isOver
                ? "border-turn text-turn"
                : "discard-idle border-white/80 text-white"
          }`}
        >
          {/* Fills from the bottom while the card rests here; full means letting go discards. */}
          <span
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 bg-turn"
            style={{
              height: drop.isOver ? "100%" : "0%",
              transition: drop.isOver ? `height ${ARM_MS}ms linear` : "none",
            }}
          />
          <span className="relative">
            <TrashIcon open={ready} />
          </span>
        </div>
      </span>
    </div>
  );
}
