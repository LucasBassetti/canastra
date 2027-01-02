import { otherTeam, type RoundSummary, type TeamId, type TeamRoundScore } from "../../../engine/types";
import { t } from "../../i18n/pt-BR";
import { useCountUp } from "../../lib/useCountUp";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import type { SeatMeta } from "../table/types";

type Props = {
  microphone?: React.ReactNode;
  summary: RoundSummary;
  myTeam: TeamId;
  mySeat: number;
  seats: SeatMeta[];
  gameOver: { winner: TeamId } | null;
  onNext: () => void;
  onHome: () => void;
  /** Game over: a new game at the same table, same people and bots. */
  onRematch: () => void;
};

const ROWS: Array<[keyof TeamRoundScore, string]> = [
  ["meldPoints", t.summary.meldPoints],
  ["canastaBonus", t.summary.canastaBonus],
  ["goOutBonus", t.summary.goOutBonus],
  ["handPenalty", t.summary.handPenalty],
  ["noCleanCanastaPenalty", t.summary.noCleanPenalty],
];

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export function RoundSummaryDialog({
  microphone,
  summary,
  myTeam,
  mySeat,
  seats,
  gameOver,
  onNext,
  onHome,
  onRematch,
}: Props) {
  const them = otherTeam(myTeam);
  const who =
    summary.wentOutSeat === null
      ? null
      : summary.wentOutSeat === mySeat
        ? t.room.you
        : (seats[summary.wentOutSeat]?.name ?? t.table.bot);

  return (
    <Dialog open labelledBy="round-summary-title">
      {microphone && <div className="float-left">{microphone}</div>}
      <h2 id="round-summary-title" className="text-center text-[26px] font-extrabold">
        {gameOver
          ? gameOver.winner === myTeam
            ? t.gameOver.weWon
            : t.gameOver.theyWon
          : t.summary.title(summary.round)}
      </h2>
      <p className="mt-1 text-center text-[18px] text-white/85">
        {who ? t.summary.wentOut(who) : t.summary.stockOut}
      </p>

      <table className="mt-4 w-full text-[18px] tabular-nums">
        <thead>
          <tr className="text-[16px] text-white/75">
            <th scope="col" className="text-left font-semibold" />
            <th scope="col" className="w-20 text-right font-bold text-us">
              {t.table.us}
            </th>
            <th scope="col" className="w-20 text-right font-bold text-them">
              {t.table.them}
            </th>
          </tr>
        </thead>
        <tbody>
          {ROWS.filter(([key]) => summary.teams[myTeam][key] !== 0 || summary.teams[them][key] !== 0).map(
            ([key, label]) => (
              <tr key={key} className="border-t border-white/10">
                <th scope="row" className="py-1.5 text-left font-medium">
                  {label}
                </th>
                <td className="text-right">{signed(summary.teams[myTeam][key])}</td>
                <td className="text-right">{signed(summary.teams[them][key])}</td>
              </tr>
            ),
          )}
          <tr className="border-t-2 border-white/30 font-extrabold">
            <th scope="row" className="py-2 text-left">
              {t.summary.total}
            </th>
            <td className="text-right">{signed(summary.teams[myTeam].total)}</td>
            <td className="text-right">{signed(summary.teams[them].total)}</td>
          </tr>
          <tr className="text-[22px] font-extrabold">
            <th scope="row" className="py-2 text-left">
              {gameOver ? t.gameOver.finalScore : t.summary.score}
            </th>
            <td className="text-right">
              <CountUp
                to={summary.scoresAfter[myTeam]}
                from={summary.scoresAfter[myTeam] - summary.teams[myTeam].total}
              />
            </td>
            <td className="text-right">
              <CountUp
                to={summary.scoresAfter[them]}
                from={summary.scoresAfter[them] - summary.teams[them].total}
              />
            </td>
          </tr>
        </tbody>
      </table>

      <div className="mt-5 flex flex-col gap-2">
        {gameOver ? (
          <>
            <Button onClick={onRematch}>{t.actions.playAgain}</Button>
            <Button variant="secondary" onClick={onHome}>
              {t.actions.backHome}
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onNext}>{t.actions.nextRound}</Button>
            <p className="text-center text-[15px] text-white/70">{t.summary.nextRoundSoon}</p>
          </>
        )}
      </div>
    </Dialog>
  );
}

/** The new team score counts up from the old one, so the round's result reads as a change. */
function CountUp({ from, to }: { from: number; to: number }) {
  const value = useCountUp(from, to);
  return <>{value}</>;
}
