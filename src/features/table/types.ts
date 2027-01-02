import type { Card } from "../../../engine/cards";

export type TeamSide = "us" | "them";

export type SeatViewModel = {
  seat: number;
  name: string;
  isMe: boolean;
  speaking?: boolean;
  isBot: boolean;
  takenOver: boolean;
  team: TeamSide;
  handCount: number;
  isActive: boolean;
};

export type MeldViewModel = {
  id: string;
  /** Ordered low to high as they sit on the table. */
  cards: Card[];
  isDirty: boolean;
  /** Laid down this turn, not sent yet. */
  isStaged?: boolean;
};

export type SeatMeta = { name: string | null; isBot: boolean; takenOver: boolean };

/** Another player's melds being laid down right now (not sent yet), as the server shares them. */
export type TableDraft = {
  seat: number;
  team: "A" | "B";
  melds: import("../../../engine/melds").Meld[];
  newMeldIds: string[];
};
