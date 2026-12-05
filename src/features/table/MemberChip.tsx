import { t } from "../../i18n/pt-BR";
import type { SeatViewModel } from "./types";

/** One player in a team header: avatar, name and card count. The active player gets a yellow ring. */
export function MemberChip({ seat }: { seat: SeatViewModel }) {
  return (
    <div
      data-seat={seat.seat}
      className={`flex min-w-0 items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-0.5 ${
        seat.isActive ? "bg-turn text-ink-black" : "bg-felt-950/60"
      }`}
    >
      <span
        aria-hidden="true"
        className={`grid size-8 shrink-0 place-items-center rounded-full text-[16px] font-extrabold ${
          seat.isActive ? "bg-ink-black text-turn" : seat.team === "us" ? "bg-us-strong" : "bg-them-strong"
        }`}
      >
        {seat.isBot ? <RobotIcon /> : seat.name.slice(0, 1).toUpperCase()}
      </span>
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate whitespace-nowrap text-[15px] font-bold">
          {seat.isMe ? t.table.you : seat.name}
        </span>
        <span className="truncate whitespace-nowrap text-[13px] font-semibold tabular-nums opacity-85">
          {seat.isActive ? t.table.playing : t.table.handCount(seat.handCount)}
          {seat.takenOver ? ` · ${t.table.botPlaying}` : ""}
        </span>
      </span>
    </div>
  );
}

function RobotIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2a1.5 1.5 0 0 1 .75 2.8V6H17a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3h4.25V4.8A1.5 1.5 0 0 1 12 2ZM9 11a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm6 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm-6 5v1h6v-1H9ZM1 11h2v4H1v-4Zm20 0h2v4h-2v-4Z" />
    </svg>
  );
}
