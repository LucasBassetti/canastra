export const MELD_CARD_MAX = 54;
export const MELD_CARD_MIN = 22;
/** Largest meld card on the side the player enlarged: about the size of a card in the hand. */
export const MELD_CARD_ZOOM = 66;
/** Share of a meld card left visible under the next one (corner index strip). */
export const MELD_VISIBLE = 0.47;
const CARD_RATIO = 1.4;
const ROW_GAP = 8;
const COL_GAP = 6;
/** Room kept free on each row: sub-pixel widths and scrollbars must not push a meld to a new row. */
const ROW_SLACK = 6;

export const meldWidth = (cards: number, cardWidth: number) =>
  cardWidth + (cards - 1) * cardWidth * MELD_VISIBLE;

/** Rows needed to lay out melds (in order, wrapping) at a given card width. */
export function rowsNeeded(meldLengths: readonly number[], cardWidth: number, width: number): number {
  let rows = meldLengths.length > 0 ? 1 : 0;
  let used = 0;
  const room = width - ROW_SLACK;
  for (const len of meldLengths) {
    const w = meldWidth(len, cardWidth);
    if (used > 0 && used + COL_GAP + w > room) {
      rows++;
      used = w;
    } else {
      used += (used > 0 ? COL_GAP : 0) + w;
    }
  }
  return rows;
}

/** Height the melds take at a given card width (0 when there are none). */
export function meldsHeight(meldLengths: readonly number[], cardWidth: number, width: number): number {
  const rows = rowsNeeded(meldLengths, cardWidth, width);
  return rows * cardWidth * CARD_RATIO + Math.max(0, rows - 1) * ROW_GAP;
}

/**
 * Largest card width (whole pixels) at which every meld fits in the box without scrolling.
 * Falls back to the minimum when even that doesn't fit (the box then scrolls).
 */
export function fitMeldCardWidth(
  meldLengths: readonly number[],
  width: number,
  height: number,
  max: number = MELD_CARD_MAX,
): number {
  const longest = Math.max(0, ...meldLengths);
  for (let w = max; w > MELD_CARD_MIN; w--) {
    if (meldWidth(longest, w) > width) continue;
    const rows = rowsNeeded(meldLengths, w, width);
    if (rows * (w * CARD_RATIO) + Math.max(0, rows - 1) * ROW_GAP <= height) return w;
  }
  return MELD_CARD_MIN;
}
