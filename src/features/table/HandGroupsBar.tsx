import type { CardId } from "../../../engine/cards";
import { t } from "../../i18n/pt-BR";
import { GROUP_COLORS } from "./HandView";
import type { HandGroup } from "./handGroups";

type HandGroupsBarProps = {
  groups: HandGroup[];
  /** Opening minimum still to reach, or null once the team has opened. */
  openingNeed: number | null;
  /** Points laid down this turn toward the opening; shown instead of the hand's total while set. */
  laidPoints?: number | null;
  onSelectGroup: (ids: CardId[]) => void;
  onOrganize: () => void;
  onMenu: () => void;
  canSelect: boolean;
};

/** One-line summary of the melds lined up in the hand, plus opening progress and "Organizar". */
export function HandGroupsBar({
  groups,
  openingNeed,
  laidPoints = null,
  onSelectGroup,
  onOrganize,
  onMenu,
  canSelect,
}: HandGroupsBarProps) {
  const total = laidPoints ?? groups.reduce((sum, g) => sum + g.points, 0);
  const reached = openingNeed !== null && total >= openingNeed;

  return (
    <div className="flex items-center gap-2 px-2 pt-1.5">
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
      {/* overflow-hidden keeps the pill inside its column; the group list scrolls on its own. */}
      <div className="flex h-10 min-w-0 flex-1 items-center overflow-hidden rounded-full bg-felt-950/60 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
        <div className="flex h-full min-w-0 flex-1 items-center gap-1 overflow-x-auto pl-3.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
                className="flex h-full shrink-0 items-center gap-1.5 rounded-full px-1.5 text-[16px] font-bold tabular-nums disabled:cursor-default"
              >
                <span
                  aria-hidden="true"
                  className="size-3 rounded-full"
                  style={{ background: GROUP_COLORS[i % GROUP_COLORS.length] }}
                />
                {g.points}
              </button>
            ))
          )}
        </div>
        {openingNeed !== null && (
          <span
            role="img"
            aria-label={t.table.openingProgressLabel(total, openingNeed)}
            // Yellow while short of the minimum, green once it's reached.
            className={`flex shrink-0 items-center border-l border-white/10 pr-3.5 pl-2.5 text-[16px] font-extrabold tabular-nums ${
              reached ? "text-[#4ade80]" : "text-turn"
            }`}
          >
            {total}/{openingNeed}
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={onOrganize}
        aria-label={t.table.organize}
        title={t.table.organize}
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
          strokeLinejoin="round"
        >
          <path d="M3 6h13M3 12h9M3 18h5M17 10l4 4-4 4M21 14H13" />
        </svg>
      </button>
    </div>
  );
}
