import { type Card, cardPoints } from "./cards";
import { canastaBonus, isCleanCanasta, type Meld } from "./melds";
import {
  GO_OUT_BONUS,
  type Hands,
  NO_CLEAN_CANASTA_PENALTY,
  partnerOf,
  type RoundEndReason,
  SEATS,
  type Seat,
  TEAMS,
  type TeamId,
  type TeamRoundScore,
  teamOf,
} from "./types";

export const handPoints = (cards: readonly Card[]): number =>
  cards.reduce((sum, c) => sum + cardPoints(c), 0);

export const hasCleanCanasta = (melds: readonly Meld[]): boolean => melds.some(isCleanCanasta);

/** Opening minimum from the team score at round start (REGRAS §6.1). */
export function openingMinimumFor(score: number): number {
  if (score >= 3000) return 120;
  if (score >= 1500) return 100;
  return 80;
}

function meldTotals(melds: readonly Meld[]) {
  let cards = 0;
  let bonus = 0;
  for (const meld of melds) {
    cards += handPoints(meld.slots.map((s) => s.card));
    bonus += canastaBonus(meld);
  }
  return { cards, bonus };
}

const score = (parts: Omit<TeamRoundScore, "total">): TeamRoundScore => ({
  ...parts,
  total:
    parts.meldPoints +
    parts.canastaBonus +
    parts.goOutBonus +
    parts.handPenalty +
    parts.noCleanCanastaPenalty,
});

const PENALTY_ONLY = score({
  meldPoints: 0,
  canastaBonus: 0,
  goOutBonus: 0,
  handPenalty: 0,
  noCleanCanastaPenalty: NO_CLEAN_CANASTA_PENALTY,
});

const ZERO = score({
  meldPoints: 0,
  canastaBonus: 0,
  goOutBonus: 0,
  handPenalty: 0,
  noCleanCanastaPenalty: 0,
});

/** Round scoring per REGRAS §8. */
export function scoreRound(
  melds: Record<TeamId, Meld[]>,
  hands: Hands,
  reason: RoundEndReason,
  wentOutSeat: Seat | null,
): Record<TeamId, TeamRoundScore> {
  const result = {} as Record<TeamId, TeamRoundScore>;

  if (reason === "stockExhausted") {
    const anyClean = TEAMS.some((team) => hasCleanCanasta(melds[team]));
    for (const team of TEAMS) {
      if (!anyClean) result[team] = ZERO;
      else if (!hasCleanCanasta(melds[team])) result[team] = PENALTY_ONLY;
      else {
        const totals = meldTotals(melds[team]);
        result[team] = score({
          meldPoints: totals.cards,
          canastaBonus: totals.bonus,
          goOutBonus: 0,
          handPenalty: 0,
          noCleanCanastaPenalty: 0,
        });
      }
    }
    return result;
  }

  if (wentOutSeat === null) throw new Error("wentOut round needs the seat that went out");
  const goingTeam = teamOf(wentOutSeat);
  for (const team of TEAMS) {
    const totals = meldTotals(melds[team]);
    if (team === goingTeam) {
      result[team] = score({
        meldPoints: totals.cards,
        canastaBonus: totals.bonus,
        goOutBonus: GO_OUT_BONUS,
        handPenalty: -handPoints(hands[partnerOf(wentOutSeat)]),
        noCleanCanastaPenalty: 0,
      });
    } else if (!hasCleanCanasta(melds[team])) {
      result[team] = PENALTY_ONLY;
    } else {
      const seats = SEATS.filter((s) => teamOf(s) === team);
      result[team] = score({
        meldPoints: totals.cards,
        canastaBonus: totals.bonus,
        goOutBonus: 0,
        handPenalty: -seats.reduce<number>((sum, s) => sum + handPoints(hands[s]), 0),
        noCleanCanastaPenalty: 0,
      });
    }
  }
  return result;
}
