import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";
import { t } from "../../i18n/pt-BR";
import { fitMeldCardWidth, MELD_CARD_MAX, MELD_CARD_MIN, meldsHeight } from "./fitMelds";
import { MeldView } from "./MeldView";
import { MemberChip } from "./MemberChip";
import { DROP_NEW_MELD, useDropTarget } from "./TableDnd";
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
  /** Cards are selected: melds that take them are outlined, the rest fade back. */
  fittingMeldIds?: ReadonlySet<string> | null;
  /** Shown when 3+ cards are selected: a dashed slot that lays them down as a new meld. */
  onNewMeld?: () => void;
  /** Melds (and the new-meld slot) accept cards dragged from the hand. */
  droppable?: boolean;
  /** Takes back the last play staged this turn (shown only when there's one). */
  onUndo?: () => void;
  /**
   * Keep cards readable (COMFORT_CARD wide) when room allows. Only one side gets it, the one
   * with fewer cards on the table, so the two reservations never push the hand off screen.
   */
  keepReadable?: boolean;
};

/** Below this card width melds switch to compact cards (one suit, ribbon as a colored line). */
const COMPACT_BELOW = 34;
/** Card width a panel keeps, room permitting, however crowded the other side is. */
const COMFORT_CARD = 44;

const SIDE_STYLES: Record<TeamSide, { panel: string; title: string }> = {
  them: { panel: "border-them bg-them/12", title: "bg-them-strong" },
  us: { panel: "border-us bg-us/12", title: "bg-us-strong" },
};

/** One team: who is in it, its score and every meld it has laid down. */
export function TeamPanel({
  side,
  score,
  members,
  melds,
  onMeldPress,
  animateNew,
  fittingMeldIds = null,
  onNewMeld,
  droppable = false,
  keepReadable = false,
  onUndo,
}: TeamPanelProps) {
  const slotDrop = useDropTarget(DROP_NEW_MELD, droppable && onNewMeld !== undefined);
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
  // The "new meld" slot takes the room of a three-card meld in the fit.
  const lengths = [...melds.map((m) => m.cards.length), ...(onNewMeld ? [3] : [])];

  // Bring the slot into view when it appears in a crowded panel.
  const slot = useRef<HTMLButtonElement>(null);
  const showSlot = onNewMeld !== undefined;
  useEffect(() => {
    if (!showSlot) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    slot.current?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [showSlot]);
  const fitted = box.width > 0 ? fitMeldCardWidth(lengths, box.width, box.height) : MELD_CARD_MAX;
  // Safety net: if the browser still wraps the melds into more rows than the math expected
  // (fonts, sub-pixel widths), step the cards down until nothing is cut off.
  const [shrink, setShrink] = useState(0);
  const fitKey = `${lengths.join()}|${box.width}|${box.height}`;
  const [shrinkKey, setShrinkKey] = useState(fitKey);
  if (shrinkKey !== fitKey) {
    setShrinkKey(fitKey);
    setShrink(0);
  }
  const cardWidth = Math.max(MELD_CARD_MIN, fitted - shrink);
  useLayoutEffect(() => {
    const el = area.current;
    if (el && cardWidth > MELD_CARD_MIN && el.scrollHeight > el.clientHeight + 1) setShrink((s) => s + 1);
  });
  // Taller share for the side with more cards on the table; an empty side keeps just its header.
  // Share of the height = what this panel needs at full card size (header + its rows of melds).
  // Both panels use the same rule, so when space is short they shrink by the same proportion
  // and end up with similar card sizes instead of one side getting tiny cards.
  const HEADER_ROOM = 64; // header row + the gap above the melds
  const EMPTY_ROOM = 28;
  const weight =
    HEADER_ROOM +
    (lengths.length === 0 ? EMPTY_ROOM : meldsHeight(lengths, MELD_CARD_MAX, box.width || 340) + 8);
  // Shares follow the weights, but the header is fixed: a side with few melds next to a crowded
  // one ended up with tiny cards. Guarantee readable cards (COMFORT_CARD wide) when there's room,
  // capped so both panels and the hand still fit.
  const comfort =
    lengths.length === 0 ? 0 : HEADER_ROOM + meldsHeight(lengths, COMFORT_CARD, box.width || 340) + 8;
  // A side with nothing on the table only shows its header and "Nenhum jogo baixado": it keeps
  // exactly that height and never shrinks below it (the other side gives up the room instead).
  const empty = melds.length === 0 && !onNewMeld;

  return (
    <section
      aria-labelledby={headingId}
      // Never taller than it needs at full card size (+ a little slack for borders): spare
      // height goes to the gaps between the table's sections instead of empty panel space.
      style={
        empty
          ? ({ flex: "0 0 auto", "--meld-card-w": `${cardWidth}px` } as CSSProperties)
          : ({
              flex: `${weight} 1 0px`,
              maxHeight: `${weight + 12}px`,
              minHeight: keepReadable && comfort > 0 ? `min(${Math.round(comfort)}px, 22dvh)` : undefined,
              "--meld-card-w": `${cardWidth}px`,
            } as CSSProperties)
      }
      className={`mx-1.5 my-1 flex min-h-[84px] flex-col overflow-hidden rounded-2xl border-2 ${styles.panel}`}
    >
      <header className="flex items-center gap-1.5 px-1.5 pt-1.5">
        <h2
          id={headingId}
          className={`shrink-0 rounded-full px-2.5 py-1 text-[16px] font-extrabold tabular-nums ${styles.title}`}
        >
          {title} {/* Keyed by score: a new round's score bumps once (not on first load). */}
          <span key={score} className={`text-[18px] ${animateNew ? "score-bump" : ""}`}>
            {score}
          </span>
        </h2>
        <div className="flex min-w-0 flex-1 gap-1.5">
          {members.map((m) => (
            <MemberChip key={m.seat} seat={m} />
          ))}
        </div>
        {onUndo && (
          // Undo sits with the melds it takes back, out of the way of the table's middle.
          <button
            type="button"
            onClick={onUndo}
            aria-label={t.actions.undo}
            title={t.actions.undo}
            className="discard-appear grid size-10 shrink-0 place-items-center rounded-full bg-felt-950/70 text-white shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.25)] transition-[scale] duration-150 active:scale-[0.96]"
          >
            <svg
              aria-hidden="true"
              width="20"
              height="20"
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
      </header>
      <div ref={area} className="min-h-0 flex-1 overflow-y-auto px-1.5 pt-2.5 pb-1.5">
        <div className="flex flex-wrap content-start justify-center gap-x-1.5 gap-y-2">
          {melds.length === 0 && !onNewMeld && (
            <p className="py-1 text-center text-[16px] text-white/70">{t.table.noMeldsYet}</p>
          )}
          {melds.map((meld) => (
            <MeldView
              key={meld.id}
              meld={meld}
              onPress={onMeldPress ? () => onMeldPress(meld.id) : undefined}
              animateOnMount={animateNew}
              outlined={fittingMeldIds?.has(meld.id) ?? false}
              dimmed={fittingMeldIds !== null && !fittingMeldIds.has(meld.id)}
              compact={cardWidth < COMPACT_BELOW}
              droppable={droppable}
            />
          ))}
          {onNewMeld && (
            <button
              ref={(el) => {
                slot.current = el;
                slotDrop.setNodeRef(el);
              }}
              type="button"
              onClick={onNewMeld}
              aria-label={t.actions.newMeldLabel}
              // Sized like a three-card meld so the fit keeps it on screen.
              className={`new-meld-slot ${slotDrop.isOver ? "scale-[1.06]" : ""} flex h-[calc(var(--meld-card-w)*1.4)] w-[calc(var(--meld-card-w)*1.94)] flex-col items-center justify-center rounded-[8px] border-[3px] border-dashed border-turn bg-turn/25 text-turn`}
            >
              <span
                aria-hidden="true"
                className="text-[max(18px,calc(var(--meld-card-w)*0.6))] leading-none font-black"
              >
                +
              </span>
              <span className="text-[max(11px,calc(var(--meld-card-w)*0.27))] leading-tight font-extrabold">
                {t.actions.newMeld}
              </span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
