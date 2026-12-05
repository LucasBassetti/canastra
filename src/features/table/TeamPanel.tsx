import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import { t } from "../../i18n/pt-BR";
import { fitMeldCardWidth, MELD_CARD_MAX } from "./fitMelds";
import { MeldView } from "./MeldView";
import { MemberChip } from "./MemberChip";
import type { MeldViewModel, SeatViewModel, TeamSide } from "./types";

type TeamPanelProps = {
  side: TeamSide;
  score: number;
  members: SeatViewModel[];
  melds: MeldViewModel[];
  /** Set when cards are selected: our melds become tap targets for adding cards. */
  onMeldPress?: (meldId: string) => void;
  /** Once the table is on screen, newly laid cards animate in. */
  animateNew: boolean;
};

const SIDE_STYLES: Record<TeamSide, { panel: string; title: string }> = {
  them: { panel: "border-them bg-them/12", title: "bg-them-strong" },
  us: { panel: "border-us bg-us/12", title: "bg-us-strong" },
};

/** One team: who is in it, its score and every meld it has laid down. */
export function TeamPanel({ side, score, members, melds, onMeldPress, animateNew }: TeamPanelProps) {
  const styles = SIDE_STYLES[side];
  const title = side === "us" ? t.table.us : t.table.them;
  const headingId = `team-${side}`;

  // Card size is fitted to the room this panel gets, so every meld stays visible.
  const area = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setBox({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const lengths = melds.map((m) => m.cards.length);
  const cardWidth = box.width > 0 ? fitMeldCardWidth(lengths, box.width, box.height) : MELD_CARD_MAX;
  // Taller share for the side with more cards on the table; an empty side keeps just its header.
  const weight = 1 + lengths.reduce((sum, n) => sum + n, 0);

  return (
    <section
      aria-labelledby={headingId}
      style={{ flex: `${weight} 1 0px`, "--meld-card-w": `${cardWidth}px` } as CSSProperties}
      className={`mx-1.5 my-1 flex min-h-[84px] flex-col overflow-hidden rounded-2xl border-2 ${styles.panel}`}
    >
      <header className="flex items-center gap-1.5 px-1.5 pt-1.5">
        <h2
          id={headingId}
          className={`shrink-0 rounded-full px-2.5 py-1 text-[16px] font-extrabold tabular-nums ${styles.title}`}
        >
          {title} <span className="text-[18px]">{score}</span>
        </h2>
        <div className="flex min-w-0 flex-1 gap-1.5">
          {members.map((m) => (
            <MemberChip key={m.seat} seat={m} />
          ))}
        </div>
      </header>
      <div ref={area} className="min-h-0 flex-1 overflow-y-auto px-1 pt-1 pb-1">
        <div className="flex flex-wrap content-start justify-center gap-x-1.5 gap-y-2">
          {melds.length === 0 && (
            <p className="py-1 text-center text-[16px] text-white/70">{t.table.noMeldsYet}</p>
          )}
          {melds.map((meld) => (
            <MeldView
              key={meld.id}
              meld={meld}
              onPress={onMeldPress ? () => onMeldPress(meld.id) : undefined}
              animateOnMount={animateNew}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
