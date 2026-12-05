import { t } from "../../i18n/pt-BR";
import type { SeatViewModel } from "./types";

type SeatBadgeProps = {
  seat: SeatViewModel;
  /** Horizontal for the top seat (saves height), vertical for the side seats. */
  layout?: "vertical" | "horizontal";
};

export function SeatBadge({ seat, layout = "vertical" }: SeatBadgeProps) {
  const ring = seat.isActive ? "ring-turn ring-[4px]" : seat.team === "us" ? "ring-us" : "ring-them";
  const horizontal = layout === "horizontal";

  return (
    <div className={horizontal ? "flex items-center gap-2" : "flex w-[84px] flex-col items-center gap-1"}>
      <div
        className={`grid size-12 shrink-0 place-items-center rounded-full bg-felt-950 text-[22px] font-extrabold ring-[3px] ${ring}`}
      >
        {seat.isBot ? <RobotIcon /> : <span aria-hidden="true">{seat.name.slice(0, 1)}</span>}
      </div>
      <div className={`flex flex-col ${horizontal ? "items-start" : "items-center"} gap-0.5`}>
        <span className="max-w-[84px] truncate text-[16px] font-semibold leading-tight">
          {seat.isBot ? t.table.bot : seat.name}
        </span>
        {seat.takenOver && (
          <span className="whitespace-nowrap text-[13px] font-semibold text-turn">{t.table.botPlaying}</span>
        )}
        <span className="whitespace-nowrap rounded-full bg-felt-950/70 px-2 text-[14px] font-semibold tabular-nums text-white/85">
          {t.table.handCount(seat.handCount)}
        </span>
      </div>
    </div>
  );
}

function RobotIcon() {
  return (
    <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2a1.5 1.5 0 0 1 .75 2.8V6H17a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3h4.25V4.8A1.5 1.5 0 0 1 12 2ZM9 11a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm6 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm-6 5v1h6v-1H9ZM1 11h2v4H1v-4Zm20 0h2v4h-2v-4Z" />
    </svg>
  );
}
