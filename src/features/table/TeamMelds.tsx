import { t } from "../../i18n/pt-BR";
import { MeldView } from "./MeldView";
import type { MeldViewModel, TeamSide } from "./types";

type TeamMeldsProps = {
  side: TeamSide;
  melds: MeldViewModel[];
  onMeldPress?: (meldId: string) => void;
};

export function TeamMelds({ side, melds, onMeldPress }: TeamMeldsProps) {
  return (
    <section
      aria-label={side === "us" ? t.table.ourMelds : t.table.theirMelds}
      className="min-h-0 flex-1 overflow-y-auto px-2 py-1.5 [--meld-card-w:min(46px,calc((100vw-20px)/8.1))]"
    >
      {melds.length === 0 ? (
        <p className="py-4 text-center text-[16px] text-white/60">{t.table.noMeldsYet}</p>
      ) : (
        <div className="flex flex-wrap content-start justify-center gap-x-1.5 gap-y-2">
          {melds.map((meld) => (
            <MeldView
              key={meld.id}
              meld={meld}
              onPress={onMeldPress ? () => onMeldPress(meld.id) : undefined}
            />
          ))}
        </div>
      )}
    </section>
  );
}
