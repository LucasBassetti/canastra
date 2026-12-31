import { useEffect, useRef, useState } from "react";
import { autoZoomSide, type ZoomSituation } from "./autoZoom";
import type { TeamSide } from "./types";

/** Wait after a tap before zooming, so picking several cards in a row doesn't move the table. */
const SELECTION_DELAY_MS = 300;
/** With a single card the player may still be choosing: leave time for the next move. */
const ONE_CARD_DELAY_MS = 3000;

type TableZoomOptions = ZoomSituation & {
  /** The menu option. Off: only the magnifiers zoom. */
  auto: boolean;
  isMyTurn: boolean;
  weHaveMelds: boolean;
  /** Changes with the selected cards. */
  selectionKey: string;
  roundNumber: number;
};

/**
 * Which team's melds are enlarged. One side at a time; the end of my turn puts the table back to
 * normal. With `auto`, what I'm doing picks the side, until I touch a magnifier: then the table
 * is mine for the rest of the turn.
 */
export function useTableZoom(o: TableZoomOptions) {
  const [zoom, setZoom] = useState<{ side: TeamSide; auto: boolean } | null>(null);
  const [byHand, setByHand] = useState(false);

  // Reset while rendering (not in an effect), so cards flying to the pile aim at its final spot.
  const turnKey = `${o.roundNumber}-${o.isMyTurn}`;
  const [lastTurn, setLastTurn] = useState(turnKey);
  if (lastTurn !== turnKey) {
    setLastTurn(turnKey);
    setByHand(false);
    if (!o.isMyTurn) setZoom(null);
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
    const apply = () => {
      // Never move the melds under a finger that is dragging a card to them.
      if (pointerDown.current) timer = setTimeout(apply, 120);
      else if (target !== null) setZoom({ side: target, auto: true });
      else setZoom((z) => (z?.auto ? null : z));
    };
    // Letting go of a card waits too: swapping it for another one shouldn't bounce the table.
    const tapped = o.selectedCount > 0 || (target === null && o.playing);
    const delay = o.selectedCount === 1 ? ONE_CARD_DELAY_MS : tapped ? SELECTION_DELAY_MS : 0;
    let timer = setTimeout(apply, delay);
    return () => clearTimeout(timer);
  }, [target, o.selectionKey]);

  const hasMelds = zoom?.side === "us" ? o.weHaveMelds : o.theyHaveMelds;
  const side = zoom && hasMelds ? zoom.side : null;
  return {
    side,
    toggle: (pressed: TeamSide) => {
      setByHand(true);
      setZoom(side === pressed ? null : { side: pressed, auto: false });
    },
  };
}
