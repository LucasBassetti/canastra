import { t } from "../../i18n/pt-BR";
import { SeatAvatar } from "../../ui/SeatAvatar";
import type { SeatViewModel } from "./types";

/**
 * One player in a team header: avatar, name and card count. The active player's chip is yellow.
 */
export function MemberChip({ seat }: { seat: SeatViewModel }) {
  return (
    <div
      data-seat={seat.seat}
      className={`flex min-w-0 items-center gap-1 rounded-full py-0.5 pr-2 pl-0.5 ${
        seat.isActive ? "bg-turn text-ink-black" : "bg-felt-950/60"
      }`}
    >
      <span className="relative shrink-0">
        <SeatAvatar
          // A bot playing for someone who's away shows as the robot, next to the person's name.
          kind={seat.isBot || seat.takenOver ? "bot" : "human"}
          name={seat.name}
          iconSize={18}
          className={`size-8 text-[16px] max-[379px]:size-7 ${seat.speaking ? "ring-[3px] ring-green-400" : ""} ${
            seat.isActive ? "bg-ink-black text-turn" : seat.team === "us" ? "bg-us-strong" : "bg-them-strong"
          }`}
        />
        {seat.speaking && (
          <span
            aria-hidden="true"
            className="voice-indicator pointer-events-none absolute inset-0 rounded-full"
          >
            <span className="absolute -right-[3px] -bottom-[3px] flex size-[17px] items-center justify-center gap-[1.5px] rounded-full bg-green-400 ring-[1.5px] ring-felt-950">
              <span className="h-[6px] w-[2px] rounded-full bg-felt-950" />
              <span className="h-[11px] w-[2px] rounded-full bg-felt-950" />
              <span className="h-[7px] w-[2px] rounded-full bg-felt-950" />
            </span>
          </span>
        )}
      </span>
      <span className="flex min-w-[58px] flex-col leading-tight">
        <span className="truncate whitespace-nowrap text-[15px] font-bold max-[379px]:text-[14px]">
          {seat.isMe ? t.table.you : seat.name}
        </span>
        <span className="truncate whitespace-nowrap text-[13px] font-semibold tabular-nums max-[379px]:text-[12px] opacity-85">
          {seat.isActive ? t.table.playing : t.table.handCount(seat.handCount)}
        </span>
        {seat.takenOver && <span className="sr-only">{t.table.botPlaying}</span>}
      </span>
    </div>
  );
}
