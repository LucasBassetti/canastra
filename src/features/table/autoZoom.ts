import type { TeamSide } from "./types";

export type ZoomSituation = {
  /** My turn to lay down and discard. */
  playing: boolean;
  /** Building the take of the discard pile. */
  taking: boolean;
  /** This turn's cards came from the pile. */
  tookPile: boolean;
  /** Something was laid down this turn: more may follow. */
  laidDown: boolean;
  selectedCount: number;
  /** The selection goes into one of our melds, or is a new meld by itself. */
  selectionPlays: boolean;
  theyHaveMelds: boolean;
};

/**
 * Which side the automatic zoom enlarges, from what the player is doing:
 * - ours while laying down (after going for the pile or playing something) or when the selection
 *   plays;
 * - theirs when the one selected card fits none of our melds: it's likely the discard, and their
 *   melds say whether it helps them.
 * With nothing selected and nothing laid down there's no reason to zoom: null puts the table back
 * to normal. "keep" leaves it as it is.
 */
export function autoZoomSide(s: ZoomSituation): TeamSide | "keep" | null {
  if (!s.playing && !s.taking) return null;
  if (s.selectedCount > 0) {
    if (s.selectionPlays) return "us";
    return s.selectedCount === 1 && s.playing && s.theyHaveMelds ? "them" : "keep";
  }
  return s.taking || s.tookPile || s.laidDown ? "us" : null;
}
