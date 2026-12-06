/** Room codes are four letters (no I or O). */
const CODE = /^[A-HJ-NP-Z]{4}$/;

/**
 * Finds the room code in what the player pasted: a full invite link (…/sala/ABCD), the WhatsApp
 * invite text, or just the four letters.
 */
export function parseRoomCode(text: string): string | null {
  const fromLink = text.match(/\/sala\/([A-Za-z]{4})(?![A-Za-z])/);
  if (fromLink?.[1]) return fromLink[1].toUpperCase();
  const fromInvite = text.match(/c[oó]digo\s+([A-Za-z]{4})(?![A-Za-z])/i);
  if (fromInvite?.[1]) return fromInvite[1].toUpperCase();
  const bare = text.trim().toUpperCase();
  return CODE.test(bare) ? bare : null;
}
