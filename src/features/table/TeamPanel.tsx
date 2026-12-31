import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { t } from "../../i18n/pt-BR";
import { fitMeldCardWidth, MELD_CARD_MAX, MELD_CARD_MIN, MELD_CARD_ZOOM, meldsHeight } from "./fitMelds";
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
  /**
   * Keep cards readable (COMFORT_CARD wide) when room allows. Only one side gets it, the one
   * with fewer cards on the table, so the two reservations never push the hand off screen.
   */
  keepReadable?: boolean;
  /** "in": this side is enlarged; "out": the other one is, and this one gives up room. */
  zoom?: "none" | "in" | "out";
  /** The magnifier: enlarges this side, or puts it back. */
  onZoom?: () => void;
  /** Changes when the zoom rearranges the table. */
  layoutKey?: string;
};

/** Below this card width melds switch to compact cards (one suit, ribbon as a colored line). */
const COMPACT_BELOW = 34;
/** Card width a panel keeps, room permitting, however crowded the other side is. */
const COMFORT_CARD = 44;
/** Card width kept, room permitting, on the side that gives up room to the enlarged one. */
const ZOOMED_OUT_CARD = 32;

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
  zoom = "none",
  onZoom,
  layoutKey,
}: TeamPanelProps) {
  const slotDrop = useDropTarget(DROP_NEW_MELD, droppable && onNewMeld !== undefined);
  const styles = SIDE_STYLES[side];
  const title = side === "us" ? t.table.us : t.table.them;
  const headingId = `team-${side}`;
  const zoomLabel =
    side === "us"
      ? zoom === "in"
        ? t.table.zoomOutUs
        : t.table.zoomUs
      : zoom === "in"
        ? t.table.zoomOutThem
        : t.table.zoomThem;

  // Card size is fitted to the room this panel gets, so every meld stays visible.
  const area = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const measure = useCallback(() => {
    const el = area.current;
    if (!el) return;
    const style = getComputedStyle(el);
    const px = (v: string) => Number.parseFloat(v) || 0;
    const width = el.clientWidth - px(style.paddingLeft) - px(style.paddingRight);
    const height = el.clientHeight - px(style.paddingTop) - px(style.paddingBottom);
    setBox((b) => (b.width === width && b.height === height ? b : { width, height }));
  }, []);
  useLayoutEffect(() => {
    if (!area.current) return;
    const observer = new ResizeObserver(measure);
    observer.observe(area.current);
    return () => observer.disconnect();
  }, [measure]);
  // When the zoom rearranges the table, measure right away: the first paint already has the final
  // card size (the observer would only report after it).
  // biome-ignore lint/correctness/useExhaustiveDependencies: layoutKey is what changes the size
  useLayoutEffect(measure, [layoutKey]);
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
  const maxCard = zoom === "in" ? MELD_CARD_ZOOM : MELD_CARD_MAX;
  const fitted = box.width > 0 ? fitMeldCardWidth(lengths, box.width, box.height, maxCard) : MELD_CARD_MAX;
  // Safety net: if the browser still wraps the melds into more rows than the math expected
  // (fonts, sub-pixel widths), step the cards down until nothing is cut off.
  const [shrink, setShrink] = useState(0);
  const fitKey = `${lengths.join()}|${maxCard}|${box.width}|${box.height}`;
  const [shrinkKey, setShrinkKey] = useState(fitKey);
  if (shrinkKey !== fitKey) {
    setShrinkKey(fitKey);
    setShrink(0);
  }
  const cardWidth = Math.max(MELD_CARD_MIN, fitted - shrink);
  useLayoutEffect(() => {
    // The content's own height, not scrollHeight: melds gliding past the edges must not count.
    const tall = (content.current?.offsetHeight ?? 0) > box.height + 1;
    if (tall && box.height > 0 && cardWidth > MELD_CARD_MIN) setShrink((s) => s + 1);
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
  // Enlarged: as tall as its melds need at zoom size, taking the room before the other side does.
  // Making room: whatever is left, down to small but readable cards.
  const width = box.width || 340;
  const zoomedHeight =
    HEADER_ROOM +
    meldsHeight(lengths, fitMeldCardWidth(lengths, width, Number.POSITIVE_INFINITY, MELD_CARD_ZOOM), width) +
    8;
  const zoomedOutHeight = HEADER_ROOM + meldsHeight(lengths, ZOOMED_OUT_CARD, width) + 8;
  const size: CSSProperties =
    zoom === "in"
      ? { flex: "1000 1 0px", maxHeight: `${zoomedHeight + 12}px` }
      : zoom === "out"
        ? {
            flex: "1 1 0px",
            maxHeight: `${weight + 12}px`,
            minHeight: `min(${Math.round(zoomedOutHeight)}px, 28dvh)`,
          }
        : {
            flex: `${weight} 1 0px`,
            maxHeight: `${weight + 12}px`,
            minHeight: keepReadable && comfort > 0 ? `min(${Math.round(comfort)}px, 22dvh)` : undefined,
          };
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
          : ({ ...size, "--meld-card-w": `${cardWidth}px` } as CSSProperties)
      }
      data-meld-card-w={cardWidth}
      className="relative mx-1.5 my-1 flex min-h-[84px] flex-col rounded-2xl border-2 border-transparent"
    >
      {/* The frame is its own layer so it can glide to its new height without squashing the cards. */}
      <div
        aria-hidden="true"
        data-glide={`panel-${side}`}
        data-glide-as="box"
        className={`pointer-events-none absolute -inset-[2px] rounded-2xl border-2 ${styles.panel}`}
      />
      <header
        data-glide={`header-${side}`}
        data-glide-as="move"
        className="relative flex items-center gap-1 px-1 pt-1.5"
      >
        <h2
          id={headingId}
          className={`min-w-10 shrink-0 rounded-full px-2.5 py-1 text-center text-[20px] leading-7 font-extrabold tabular-nums max-[379px]:text-[18px] ${styles.title}`}
        >
          {/* The color, the place and the names already say whose side it is. */}
          <span className="sr-only">{title} </span>
          {/* Keyed by score: a new round's score bumps once (not on first load). */}
          <span key={score} className={animateNew ? "score-bump" : undefined}>
            {score}
          </span>
        </h2>
        <div className="flex min-w-0 flex-1 gap-1">
          {members.map((m) => (
            <MemberChip key={m.seat} seat={m} />
          ))}
        </div>
        {onZoom && melds.length > 0 && (
          <button
            type="button"
            onClick={onZoom}
            aria-label={zoomLabel}
            title={zoomLabel}
            // Taller to the finger than to the eye: the header has no room for more.
            className="relative grid size-[38px] shrink-0 place-items-center rounded-full bg-felt-950/70 text-white shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.25)] transition-[scale] duration-150 before:absolute before:-inset-x-[2px] before:-inset-y-[5px] active:scale-[0.96]"
          >
            <ZoomIcon out={zoom === "in"} />
          </button>
        )}
      </header>
      <div ref={area} className="meld-area relative min-h-0 flex-1 overflow-y-auto px-1.5 pt-2.5 pb-1.5">
        <div ref={content} className="flex flex-wrap content-start justify-center gap-x-1.5 gap-y-2">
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

/** A magnifier with a plus, or a minus while this side is enlarged. */
function ZoomIcon({ out }: { out: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    >
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d={out ? "M15.5 15.5 21 21M7.5 10.5h6" : "M15.5 15.5 21 21M7.5 10.5h6M10.5 7.5v6"} />
    </svg>
  );
}
