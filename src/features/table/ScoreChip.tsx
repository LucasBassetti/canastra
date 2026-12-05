import { t } from "../../i18n/pt-BR";
import type { TeamSide } from "./types";

export function ScoreChip({ side, score }: { side: TeamSide; score: number }) {
  return (
    <div
      className={`inline-flex items-baseline gap-1.5 rounded-full border-2 bg-felt-950/70 px-3 py-0.5 tabular-nums ${
        side === "us" ? "border-us" : "border-them"
      }`}
    >
      <span className="text-[16px] font-semibold text-white/85">
        {side === "us" ? t.table.us : t.table.them}
      </span>
      <span className="text-[20px] font-extrabold">{score}</span>
    </div>
  );
}
