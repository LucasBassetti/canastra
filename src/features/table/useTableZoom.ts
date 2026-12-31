import { type RefObject, useEffect, useRef, useState } from "react";
import { autoZoomSide, type ZoomSituation } from "./autoZoom";
import { MELD_CARD_MAX } from "./fitMelds";
import type { TeamSide } from "./types";

/** Wait after a tap before zooming, so picking several cards in a row doesn't move the table. */
const SELECTION_DELAY_MS = 300;

type TableZoomOptions = ZoomSituation & {
  /** The menu option. Off: only the magnifiers zoom. */
  auto: boolean;
  isMyTurn: boolean;
  weHaveMelds: boolean;
  /** Changes with the selected cards. */
  selectionKey: string;
  roundNumber: number;
  table: RefObject<HTMLElement | null>;
};

/**
 * Which team's melds are enlarged. One side at a time; the end of my turn puts the table back to
 * normal. With `auto`, what I'm doing picks the side, until I touch a magnifier: then the table
 * is mine for the rest of the turn.
 */
export function useTableZoom(o: TableZoomOptions) {
  const [zoom, setZoom] = useState<{ side: TeamSide; auto: boolean } | null>(null);
  const [slimAfterDraw, setSlimAfterDraw] = useState(false);
  const [byHand, setByHand] = useState(false);

  // Reset while rendering (not in an effect), so cards flying to the pile aim at its final spot.
  const turnKey = `${o.roundNumber}-${o.isMyTurn}`;
  const [lastTurn, setLastTurn] = useState(turnKey);
  if (lastTurn !== turnKey) {
    setLastTurn(turnKey);
    setByHand(false);
    if (!o.isMyTurn) {
      setZoom(null);
      setSlimAfterDraw(false);
    }
  }

  const target = o.auto && o.isMyTurn && !byHand ? autoZoomSide(o) : "keep";
  const pointerDown = useRef(false);
  useEffect(() => {
    const down = () => {
      pointerDown.current = true;
    };
    const up = () => {
      pointerDown.current = false;
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: selectionKey restarts the wait on every tap
  useEffect(() => {
    if (target === "keep") return;
    if (target === null) {
      setZoom((z) => (z?.auto ? null : z));
      return;
    }
    const apply = () => {
      // Never move the melds under a finger that is dragging a card to them.
      if (pointerDown.current) timer = setTimeout(apply, 120);
      else setZoom({ side: target, auto: true });
    };
    let timer = setTimeout(apply, o.selectedCount > 0 ? SELECTION_DELAY_MS : 0);
    return () => clearTimeout(timer);
  }, [target, o.selectionKey]);

  // Automatic: once the card is drawn, the stock and the pile give their room to the melds, but
  // only when those are smaller than they could be.
  const drawn = o.auto && o.playing;
  useEffect(() => {
    if (!drawn) return setSlimAfterDraw(false);
    // Next frame: opening the game mid-turn, the panels are still fitting their cards.
    const frame = requestAnimationFrame(() => {
      const sizes = o.table.current?.querySelectorAll<HTMLElement>("[data-meld-card-w]") ?? [];
      setSlimAfterDraw([...sizes].some((el) => Number(el.dataset.meldCardW) < MELD_CARD_MAX));
    });
    return () => cancelAnimationFrame(frame);
  }, [drawn, o.table]);

  const hasMelds = zoom?.side === "us" ? o.weHaveMelds : o.theyHaveMelds;
  const side = zoom && hasMelds ? zoom.side : null;
  return {
    side,
    /** The middle of the table shrinks to a thin strip. */
    slimMiddle: side !== null || slimAfterDraw,
    toggle: (pressed: TeamSide) => {
      setByHand(true);
      setZoom(side === pressed ? null : { side: pressed, auto: false });
    },
  };
}
