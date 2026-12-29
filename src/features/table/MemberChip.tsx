import { t } from "../../i18n/pt-BR";
import { SeatAvatar } from "../../ui/SeatAvatar";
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
      <SeatAvatar
        // A bot playing for someone who's away shows as the robot, next to the person's name.
        kind={seat.isBot || seat.takenOver ? "bot" : "human"}
        name={seat.name}
        iconSize={18}
        className={`size-8 text-[16px] ${
          seat.isActive ? "bg-ink-black text-turn" : seat.team === "us" ? "bg-us-strong" : "bg-them-strong"
        }`}
      />
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate whitespace-nowrap text-[15px] font-bold">
          {seat.isMe ? t.table.you : seat.name}
        </span>
        <span className="truncate whitespace-nowrap text-[13px] font-semibold tabular-nums opacity-85">
          {seat.isActive ? t.table.playing : t.table.handCount(seat.handCount)}
        </span>
        {seat.takenOver && <span className="sr-only">{t.table.botPlaying}</span>}
      </span>
    </div>
  );
}
