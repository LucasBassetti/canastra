import { type Card, type CardId, cardFromId, createDeck } from "./cards";
import type { Meld } from "./melds";
import type { GameEvent, GameState, Hands, RoundState, TeamId } from "./types";
import type { PlayerView } from "./view";

/**
 * Compact forms of a game, for storage and for sending it to the table. The engine always works
 * on the full form; only the database and the wire see these, which are several times smaller
 * (database reads and writes are what the free plan limits).
 *
 * Every card is a 2-character code (its index in the deck, base 62), and lists of cards are
 * those codes back to back in one string: 15 cards take 30 bytes instead of ~90.
 */

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const DECK = createDeck();
const CODE_OF = new Map<CardId, string>(
  DECK.map((card, i) => [card.id, `${ALPHABET[Math.floor(i / 62)]}${ALPHABET[i % 62]}`]),
);
const CARD_OF = new Map<string, Card>(DECK.map((card) => [CODE_OF.get(card.id) as string, card]));

const code = (card: Card): string => CODE_OF.get(card.id) ?? card.id;
const fromCode = (c: string): Card => CARD_OF.get(c) ?? cardFromId(c);

/** A list of cards as one string of 2-character codes. */
export const packCards = (cards: readonly Card[]): string => cards.map(code).join("");
export function unpackCards(packed: string): Card[] {
  const out: Card[] = [];
  for (let i = 0; i < packed.length; i += 2) out.push(fromCode(packed.slice(i, i + 2)));
  return out;
}

/**
 * A team's melds as one string: "id,suit,slots|id,suit,slots", where each slot is the card code
 * plus one character for position and wildness (suit "-" for none).
 */
export type StoredMelds = string;
const packMeld = (meld: Meld): string =>
  `${meld.id},${meld.suit ?? "-"},${meld.slots
    .map((slot) => `${code(slot.card)}${ALPHABET[slot.position * 2 + (slot.isWild ? 1 : 0)]}`)
    .join("")}`;
function unpackMeld(packed: string): Meld {
  const [id = "", suit = "-", body = ""] = packed.split(",");
  const slots: Meld["slots"] = [];
  for (let i = 0; i < body.length; i += 3) {
    const n = ALPHABET.indexOf(body[i + 2] as string);
    slots.push({ card: fromCode(body.slice(i, i + 2)), position: n >> 1, isWild: (n & 1) === 1 });
  }
  return { id, suit: (suit === "-" ? null : suit) as Meld["suit"], slots };
}
export const packMelds = (melds: readonly Meld[]): StoredMelds => melds.map(packMeld).join("|");
export const unpackMelds = (packed: StoredMelds): Meld[] =>
  packed === "" ? [] : packed.split("|").map(unpackMeld);

/** An event as one short string: "seq.seat.type.payload" (cards as codes). */
export type StoredEvent = string;
const TYPE_CODE = {
  drewFromStock: "d",
  redrew: "r",
  tookDiscardPile: "t",
  laidDown: "l",
  extended: "e",
  discarded: "x",
  wentOut: "w",
} as const;
const TYPE_OF = Object.fromEntries(Object.entries(TYPE_CODE).map(([k, v]) => [v, k])) as Record<
  string,
  GameEvent["type"]
>;

export function encodeEvent(event: GameEvent): StoredEvent {
  const head = `${event.seq}.${event.seat}.${TYPE_CODE[event.type]}`;
  switch (event.type) {
    case "redrew":
      return `${head}.${code(event.discarded)}`;
    case "discarded":
      return `${head}.${code(event.card)}`;
    case "tookDiscardPile":
      return `${head}.${packCards(event.cards)}`;
    case "laidDown":
    case "extended":
      return `${head}.${event.meldId}:${packCards(event.cards)}`;
    default:
      return head;
  }
}

export function decodeEvent(stored: StoredEvent): GameEvent {
  const [seq = "0", seat = "0", t = "d", payload = ""] = stored.split(".");
  const base = { seq: Number(seq), seat: Number(seat) as GameEvent["seat"] };
  const type = TYPE_OF[t] as GameEvent["type"];
  switch (type) {
    case "redrew":
      return { ...base, type, discarded: fromCode(payload) };
    case "discarded":
      return { ...base, type, card: fromCode(payload) };
    case "tookDiscardPile":
      return { ...base, type, cards: unpackCards(payload) };
    case "laidDown":
    case "extended": {
      const [meldId = "", cards = ""] = payload.split(":");
      return { ...base, type, meldId, cards: unpackCards(cards) };
    }
    default:
      return { ...base, type } as GameEvent;
  }
}

const encodeMelds = (melds: Record<TeamId, Meld[]>) => ({
  A: packMelds(melds.A),
  B: packMelds(melds.B),
});
const decodeMelds = (melds: Record<TeamId, StoredMelds>) => ({
  A: unpackMelds(melds.A),
  B: unpackMelds(melds.B),
});

export type StoredRound = Omit<RoundState, "hands" | "stock" | "discardPile" | "melds" | "log"> & {
  hands: string[];
  stock: string;
  discardPile: string;
  melds: Record<TeamId, StoredMelds>;
  log: StoredEvent[];
};
export type StoredState = Omit<GameState, "round"> & { round: StoredRound; codec: 3 };

export function encodeState(state: GameState): StoredState {
  const { round } = state;
  return {
    ...state,
    codec: 3,
    round: {
      ...round,
      hands: round.hands.map(packCards),
      stock: packCards(round.stock),
      discardPile: packCards(round.discardPile),
      melds: encodeMelds(round.melds),
      log: round.log.map(encodeEvent),
    },
  };
}

/** Accepts the compact form and the full form (documents written before the codec). */
export function decodeState(stored: StoredState | GameState): GameState {
  if (!("codec" in stored)) return stored;
  const { codec: _codec, round, ...rest } = stored;
  return {
    ...rest,
    round: {
      ...round,
      hands: round.hands.map(unpackCards) as Hands,
      stock: unpackCards(round.stock),
      discardPile: unpackCards(round.discardPile),
      melds: decodeMelds(round.melds),
      log: round.log.map(decodeEvent),
    },
  };
}

/** What one seat sees, in compact form for the wire (decoded on the device). */
export type WireView = Omit<PlayerView, "hand" | "discardPile" | "melds" | "log"> & {
  hand: string;
  discardPile: string;
  melds: Record<TeamId, StoredMelds>;
  log: StoredEvent[];
  wire: 1;
};

export function encodeView(view: PlayerView): WireView {
  return {
    ...view,
    wire: 1,
    hand: packCards(view.hand),
    discardPile: packCards(view.discardPile),
    melds: encodeMelds(view.melds),
    log: view.log.map(encodeEvent),
  };
}

export function decodeView(wire: WireView | PlayerView): PlayerView {
  if (!("wire" in wire)) return wire;
  const { wire: _wire, ...rest } = wire;
  return {
    ...rest,
    hand: unpackCards(wire.hand),
    discardPile: unpackCards(wire.discardPile),
    melds: decodeMelds(wire.melds),
    log: wire.log.map(decodeEvent),
  };
}
