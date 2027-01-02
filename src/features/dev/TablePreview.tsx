import { useEffect, useState } from "react";
import { createDeck } from "../../../engine/cards";
import { CROWDED_TABLE } from "../../../engine/fixtures";
import { arrangeMeld } from "../../../engine/melds";
import { setupGame } from "../../../engine/testing";
import { projectView } from "../../../engine/view";
import { t } from "../../i18n/pt-BR";
import { TableScreen } from "../table/TableScreen";
import { useTurnController } from "../table/useTurnController";
import { Microphone } from "../voice/Microphone";

// Dev-only fixtures for layout checks. /dev/mesa: melds on both sides.
// /dev/mesa?abrir: our team hasn't opened and the hand holds many melds (long summary bar).
const params = new URLSearchParams(window.location.search);
const notOpened = params.has("abrir");
// /dev/mesa?cheia: six melds per side and a 22-card hand.
const crowded = params.has("cheia");
// /dev/mesa?desigual: many melds for them, only two for us.
const lopsided = params.has("desigual");
// /dev/mesa?lixo: nobody has opened, the pile's A♣ opens with four melds (minimum 100).
const pileOpening = params.has("lixo");
// /dev/mesa?fim: the stock ran out and it's our turn: take the pile or end the round.
const stockOut = params.has("fim");
// /dev/mesa?abrindo: their side is crowded and ours has three small melds (a first opening).
const lopsidedOpening = params.has("abrindo");
// /dev/mesa?vazia: ten melds on our side, none on theirs (their panel shows "Nenhum jogo baixado").
const emptyRivals = params.has("vazia");
const emptyRivalsTable = () =>
  setupGame({
    hands: { 0: "SA S5 S6 D4 D3 C2 C5 C8 C10 JK", 1: "C7 C9 H8", 2: "D5 D6", 3: "S7 S8 S9" },
    stock: "DK SK H9 D2 C4",
    pile: "D8 CA",
    melds: {
      A: [
        "S3 S4 S5 S6",
        "S9 S10 SJ SQ SK",
        "S2 D9 D10 DJ DQ DK DA",
        "C9 H2 CJ CQ CK",
        "H3 H4 H5 H6 H7",
        "H10 HJ HQ HK HA",
        "C3 C4 C5 C6",
        "D9 D10 DJ",
        "H3 H4 H5 H6",
        "HQ HK HA",
      ],
    },
    turnSeat: 0,
    phase: "draw",
    scores: { A: 0, B: 0 },
  });

const openedTable = setupGame({
  hands: {
    0: "S3 S4 S7 H7 H8 HJ HK CA C7 C9 CJ D8 D10 D2 C8",
    1: "C2 C3 C4 C5 C6",
    2: "S5 S6 S7 S8 S9 S10 SJ SQ SK",
    3: "D3 D4 D5 D6 D7 D9 DJ DQ DK S2",
  },
  stock: "C10 CQ CK H9 HA H4 D5",
  pile: "D9 C3",
  melds: {
    A: ["H2 H3 H4 H5 H6 H7 H8", "C4 C5 C6 C7"],
    B: ["JK S8 S9 S10 SJ SQ SK SA", "DJ S2 DK DA", "H2 H3 JK H5 H6", "H10 HJ HQ"],
  },
  turnSeat: 0,
  phase: "play",
  scores: { A: 515, B: 635 },
});
const notOpenedTable = setupGame({
  hands: {
    0: "S3 S4 S5 H7 H8 H9 C10 CJ CQ D4 D5 D6 S9 S10 SJ",
    1: "C2 C3 C4 C5 C6",
    2: "D9 D10 DJ DQ",
    3: "H2 H3 H4 H5",
  },
  stock: "C8 CK H10 HQ HA",
  pile: "D2 C7",
  melds: { B: ["JK S8 S9 S10 SJ SQ SK SA"] },
  turnSeat: 0,
  phase: "play",
  scores: { A: 0, B: 250 },
});
const pileOpeningTable = (() => {
  const state = setupGame({
    hands: {
      0: "S3 S9 HA H2 S2 H6 H9 C6 C2 C8 CQ CK DJ DQ H2",
      1: "D3 D4 D5",
      2: "D6 D7 D8",
      3: "S4 S5 S6",
    },
    stock: "HK DK SK",
    pile: "D10 C3 SJ CA",
    turnSeat: 0,
    phase: "draw",
    scores: { A: 2895, B: 4325 },
  });
  state.round.openingMinimum.A = 100;
  return state;
})();
function buildCrowdedTable(ourMelds: string[] = CROWDED_TABLE.ourMelds) {
  const state = setupGame({
    hands: { 0: CROWDED_TABLE.myHand },
    stock: "",
    melds: { A: ourMelds, B: CROWDED_TABLE.theirMelds },
    turnSeat: 0,
    phase: "draw",
    scores: { A: 4100, B: 2635 },
  });
  // Deal everything left (never a third copy) to the pile, the other seats and the stock.
  const round = state.round;
  const placed = new Set(
    [...round.hands[0], ...round.melds.A, ...round.melds.B].flatMap((x) =>
      "slots" in x ? x.slots.map((slot) => slot.card.id) : [x.id],
    ),
  );
  const rest = createDeck().filter((c) => !placed.has(c.id));
  round.discardPile = rest.splice(0, 2);
  round.hands[1] = rest.splice(0, 3);
  round.hands[2] = rest.splice(0, 4);
  round.hands[3] = rest.splice(0, 5);
  round.stock = rest;
  return state;
}
// /dev/mesa?max: a hand whose lined-up melds add up to less than it can open with (35, 85 at
// most, minimum 120). /dev/mesa?max=2: three melds.
const maxHand = params.get("max");
const maxTable = () => {
  const s = setupGame({
    hands: {
      0:
        maxHand === "2"
          ? "S4 S5 S6 S9 H2 H7 H8 H9 C5 C10 CJ CQ CA D2 D9"
          : "S2 S7 S10 H2 H4 H5 H6 C2 C3 C4 C7 C10 CJ CK DA",
    },
    stock: "SK DK HJ H3",
    pile: "C8 H5",
    turnSeat: 1,
    phase: "draw",
    scores: { A: 4905, B: 1090 },
  });
  s.round.openingMinimum.A = 120;
  return s;
};
// /dev/mesa?minimo=100: nobody of ours has opened, and the pile's 4♥ opens with 115 points, but
// only when the 2♥ stays out of its run. Any minimum above 115 says how many points are missing.
const minimum = params.get("minimo");
const minimumTable = () => {
  const s = setupGame({
    hands: { 0: "S8 H3 H5 H10 HJ H2 C4 C5 CQ CK CA D8 DQ DK DA", 1: "S3 S5", 2: "D3 D5", 3: "S9 C9" },
    stock: "SK DK HJ H3",
    pile: "C8 D9 S6 C6 D7 S10 C10 D10 H4",
    melds: { B: ["S7 S8 S2 S10 SJ", "H6 H7 H8"] },
    turnSeat: 0,
    phase: "draw",
    scores: { A: 2345, B: -250 },
  });
  s.round.openingMinimum.A = Number(minimum);
  return s;
};
const state =
  minimum !== null
    ? minimumTable()
    : maxHand !== null
      ? maxTable()
      : emptyRivals
        ? emptyRivalsTable()
        : lopsidedOpening
          ? setupGame({
              hands: {
                0: "H2 SK SA HQ JK HA C9 CJ D3 D4 D5 D7 D8 D9 D5",
                1: "S2 S3",
                2: "C10 CQ",
                3: "H8 H9",
              },
              stock: "H10 HJ C4",
              pile: "S4 DQ",
              melds: {
                B: [
                  "CQ CK CA",
                  "D10 DJ DQ DK S2",
                  "S6 S7 S8 S9 S10 SJ SQ SK",
                  "S3 S4 S5",
                  "H4 H5 H6 H7",
                  "HJ HQ HK",
                  "DA D2 D3 D4",
                  "CA C2 C3 C4 C5 C6 C7 C8 C9 D2",
                ],
                A: ["D6 D7 D8 D9", "HA H2 H3", "S9 S10 JK"],
              },
              turnSeat: 0,
              phase: "play",
              scores: { A: 3665, B: 2170 },
            })
          : stockOut
            ? (() => {
                const s = buildCrowdedTable();
                const leftover = s.round.stock;
                s.round.stock = [];
                s.round.stockExhausted = true;
                // /dev/mesa?fim&lixo: the last discard fits one of our clean melds, so both choices show.
                if (params.has("lixo")) {
                  const fits = leftover.find((card) =>
                    s.round.melds.A.some((meld) => {
                      if (meld.slots.some((slot) => slot.isWild)) return false;
                      const next = arrangeMeld([...meld.slots.map((slot) => slot.card), card]);
                      return next !== null && !next.slots.some((slot) => slot.isWild);
                    }),
                  );
                  if (fits) s.round.discardPile = [...s.round.discardPile, fits];
                }
                return s;
              })()
            : pileOpening
              ? pileOpeningTable
              : lopsided
                ? buildCrowdedTable(CROWDED_TABLE.ourMelds.slice(4))
                : crowded
                  ? buildCrowdedTable()
                  : notOpened
                    ? notOpenedTable
                    : openedTable;
// /dev/mesa?zoom: the automatic zoom (a menu option in the game) is on.
const autoZoom = params.has("zoom");
// /dev/mesa?vez=Rodrigo: it's the player on our left's turn, with that name.
const turnName = params.get("vez");
if (turnName) state.round.turnSeat = 1;
// /dev/mesa?cheia&jogar: the same table after drawing (time to lay down and discard).
if (params.has("jogar")) {
  state.round.phase = "play";
  state.round.drawnCardId = state.round.hands[0].at(-1)?.id ?? null;
}
// /dev/mesa?placar=4905,-1250: our score and theirs.
const scores = params.get("placar")?.split(",").map(Number);
if (scores) state.scores = { A: scores[0] ?? 0, B: scores[1] ?? 0 };
// /dev/mesa?nomes=Lorhanna,Marcielly,Rodrigo: the other players, in seat order.
const names = params.get("nomes")?.split(",") ?? [];
const view = projectView(state, 0);
const seats = [
  { name: "Você", isBot: false, takenOver: false },
  { name: turnName ?? names[0] ?? "Marcia", isBot: !turnName, takenOver: false },
  { name: names[1] ?? "Maria", isBot: false, takenOver: false },
  { name: names[2] ?? "José", isBot: false, takenOver: false },
];

export default function TablePreview() {
  // Dispatch "toggle-takeover" on window: a bot takes over for José, then hands the seat back.
  const [takenOver, setTakenOver] = useState(false);
  useEffect(() => {
    const toggle = () => setTakenOver((on) => !on);
    window.addEventListener("toggle-takeover", toggle);
    return () => window.removeEventListener("toggle-takeover", toggle);
  }, []);
  // Nothing is sent anywhere; the last action is kept on window for e2e checks.
  const controller = useTurnController(view, async (action) => {
    (window as unknown as { lastAction?: unknown }).lastAction = action;
    return null;
  });
  return (
    <TableScreen
      microphone={<Microphone state="off" />}
      view={view}
      seats={seats.map((s, i) => (i === 3 ? { ...s, takenOver } : s))}
      controller={controller}
      lastEvent={turnName ? t.table.drafting : null}
      onMenu={() => {}}
      autoZoom={autoZoom}
    />
  );
}
