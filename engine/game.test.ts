import { describe, expect, it } from "vitest";
import { applyAction, createGame } from "./game";
import { setupGame } from "./testing";
import type { Action, ActionResult, GameState, Seat } from "./types";
import { projectView } from "./view";

const act = (state: GameState, seat: Seat, action: Action) => applyAction(state, seat, action);
const okState = (r: ActionResult): GameState => {
  if (!r.ok) throw new Error(`Expected ok, got ${JSON.stringify(r.error)}`);
  return r.state;
};
const errorCode = (r: ActionResult) => (r.ok ? "ok" : r.error.code);
const ids = (state: GameState, seat: Seat) => state.round.hands[seat].map((c) => c.id);
const id = (state: GameState, seat: Seat, code: string) => {
  const card = state.round.hands[seat].find((c) => c.id.startsWith(code) && c.id.length === code.length + 1);
  if (!card) throw new Error(`No ${code} in hand of seat ${seat}: ${ids(state, seat)}`);
  return card.id;
};

describe("createGame", () => {
  const game = createGame("seed");

  it("deals 15 cards to each player and leaves 46 in the stock", () => {
    expect(game.round.hands.map((h) => h.length)).toEqual([15, 15, 15, 15]);
    expect(game.round.stock).toHaveLength(46);
    expect(game.round.discardPile).toHaveLength(0);
  });

  it("conserves all 106 cards", () => {
    const all = [...game.round.stock, ...game.round.hands.flat()].map((c) => c.id);
    expect(new Set(all).size).toBe(106);
  });

  it("starts with the player left of the dealer", () => {
    expect(game.round.dealer).toBe(0);
    expect(game.round.turnSeat).toBe(1);
  });

  it("is deterministic per seed", () => {
    expect(createGame("seed").round.hands).toEqual(game.round.hands);
    expect(createGame("other").round.hands).not.toEqual(game.round.hands);
  });
});

describe("turn order", () => {
  it("rejects actions out of turn", () => {
    expect(errorCode(act(createGame("s"), 2, { type: "drawFromStock" }))).toBe("NOT_YOUR_TURN");
  });

  it("draw then commit passes the turn clockwise", () => {
    let s = setupGame({ hands: { 1: "H3 H9 C4" }, stock: "D5 D6" });
    s = okState(act(s, 1, { type: "drawFromStock" }));
    expect(s.round.phase).toBe("play");
    expect(ids(s, 1)).toHaveLength(4);
    s = okState(act(s, 1, { type: "commitTurn", plays: [], discard: id(s, 1, "H9") }));
    expect(s.round.turnSeat).toBe(2);
    expect(s.round.phase).toBe("draw");
    expect(s.round.discardPile.at(-1)?.id).toBe("H9a");
    expect(s.version).toBe(2);
  });

  it("cannot commit before drawing", () => {
    const s = setupGame({ hands: { 1: "H3 H9" } });
    expect(errorCode(act(s, 1, { type: "commitTurn", plays: [], discard: "H3a" }))).toBe("WRONG_PHASE");
  });

  it("must discard when cards are left", () => {
    const s = setupGame({ hands: { 1: "H3 H9" }, phase: "play" });
    expect(errorCode(act(s, 1, { type: "commitTurn", plays: [], discard: null }))).toBe("MUST_DISCARD");
  });
});

describe("first-turn redraw (REGRAS §5.1)", () => {
  it("discards the drawn card and draws another, once", () => {
    let s = setupGame({ hands: { 1: "H3" }, stock: "D5 D6", isFirstTurn: true });
    s = okState(act(s, 1, { type: "drawFromStock" }));
    expect(ids(s, 1)).toContain("D6a");
    s = okState(act(s, 1, { type: "redrawFirstCard" }));
    expect(s.round.discardPile.map((c) => c.id)).toEqual(["D6a"]);
    expect(ids(s, 1)).toEqual(["H3a", "D5a"]);
    expect(errorCode(act(s, 1, { type: "redrawFirstCard" }))).toBe("REDRAW_NOT_ALLOWED");
  });

  it("is not allowed after the first turn", () => {
    let s = setupGame({ hands: { 1: "H3" }, stock: "D5 D6", isFirstTurn: false });
    s = okState(act(s, 1, { type: "drawFromStock" }));
    expect(errorCode(act(s, 1, { type: "redrawFirstCard" }))).toBe("REDRAW_NOT_ALLOWED");
  });
});

describe("laying down and the opening minimum (REGRAS §6.1)", () => {
  it("rejects an opening below the minimum", () => {
    const s = setupGame({ hands: { 1: "H3 H4 H5 C9" }, phase: "play" });
    const r = act(s, 1, {
      type: "commitTurn",
      plays: [{ type: "newMeld", cardIds: ["H3a", "H4a", "H5a"] }],
      discard: "C9a",
    });
    expect(r.ok ? null : r.error).toEqual({ code: "OPENING_MINIMUM_NOT_MET", needed: 80, got: 15 });
  });

  it("counts only card values, never canasta bonuses (clean or dirty)", () => {
    // Clean canasta 3♥–9♥ = 45 card points (+500 bonus that must not count).
    const clean = setupGame({ hands: { 1: "H3 H4 H5 H6 H7 H8 H9 C9 D4" }, phase: "play" });
    const r1 = act(clean, 1, {
      type: "commitTurn",
      plays: [{ type: "newMeld", cardIds: ["H3a", "H4a", "H5a", "H6a", "H7a", "H8a", "H9a"] }],
      discard: "C9a",
    });
    expect(r1.ok ? null : r1.error).toEqual({ code: "OPENING_MINIMUM_NOT_MET", needed: 80, got: 45 });

    // Dirty canasta 3♠ 4♠ JK 6♠ 7♠ 8♠ 9♠ = 60 card points (+250 bonus that must not count).
    const dirty = setupGame({ hands: { 1: "S3 S4 JK S6 S7 S8 S9 C9 D4" }, phase: "play" });
    const r2 = act(dirty, 1, {
      type: "commitTurn",
      plays: [{ type: "newMeld", cardIds: ["S3a", "S4a", "JK1", "S6a", "S7a", "S8a", "S9a"] }],
      discard: "C9a",
    });
    expect(r2.ok ? null : r2.error).toEqual({ code: "OPENING_MINIMUM_NOT_MET", needed: 80, got: 60 });
  });

  it("accepts an opening that reaches the minimum across several melds", () => {
    // J♥ Q♥ K♥ A♥ = 45 and 7♠ 8♠ 9♠ 10♠ = 35 → 80
    const s = setupGame({ hands: { 1: "HJ HQ HK HA S8 S9 S10 S7 C3 D4" }, phase: "play" });
    const r = okState(
      act(s, 1, {
        type: "commitTurn",
        plays: [
          { type: "newMeld", cardIds: ["HJa", "HQa", "HKa", "HAa"] },
          { type: "newMeld", cardIds: ["S7a", "S8a", "S9a", "S10a"] },
        ],
        discard: "C3a",
      }),
    );
    expect(r.round.opened.B).toBe(true);
    expect(r.round.melds.B).toHaveLength(2);
  });

  it("needs no minimum once the team has opened, and partners share melds", () => {
    const s = setupGame({ hands: { 3: "H6 C9 D4" }, melds: { B: ["H3 H4 H5"] }, turnSeat: 3, phase: "play" });
    const r = okState(
      act(s, 3, {
        type: "commitTurn",
        plays: [{ type: "extendMeld", meldId: "m100", cardIds: ["H6a"] }],
        discard: "C9a",
      }),
    );
    expect(r.round.melds.B[0]?.slots).toHaveLength(4);
  });

  it("rejects invalid melds and cards not in hand", () => {
    const s = setupGame({ hands: { 1: "H3 H4 H6 C9" }, phase: "play", opened: { B: true } });
    expect(
      errorCode(
        act(s, 1, {
          type: "commitTurn",
          plays: [{ type: "newMeld", cardIds: ["H3a", "H4a", "H6a"] }],
          discard: "C9a",
        }),
      ),
    ).toBe("INVALID_MELD");
    expect(errorCode(act(s, 1, { type: "commitTurn", plays: [], discard: "D9a" }))).toBe("CARD_NOT_IN_HAND");
  });
});

describe("taking the discard pile (REGRAS §6.2)", () => {
  it("is locked by a 2, a joker or a black 3 on top", () => {
    for (const top of ["H2", "JK", "S3", "C3"]) {
      const s = setupGame({ hands: { 1: "H5 H6" }, pile: `D9 ${top}` });
      expect(errorCode(act(s, 1, { type: "takeDiscardPile", plays: [] }))).toBe("DISCARD_PILE_LOCKED");
    }
  });

  it("requires the top card to be used", () => {
    const s = setupGame({ hands: { 1: "H5 H6 H7" }, pile: "D9", opened: { B: true } });
    expect(
      errorCode(
        act(s, 1, { type: "takeDiscardPile", plays: [{ type: "newMeld", cardIds: ["H5a", "H6a", "H7a"] }] }),
      ),
    ).toBe("TOP_CARD_NOT_USED");
  });

  it("requires the top card in a clean meld", () => {
    const s = setupGame({ hands: { 1: "H5 JK" }, pile: "H7", opened: { B: true } });
    expect(
      errorCode(
        act(s, 1, { type: "takeDiscardPile", plays: [{ type: "newMeld", cardIds: ["H5a", "JK1", "H7a"] }] }),
      ),
    ).toBe("TOP_CARD_NOT_CLEAN");
  });

  it("rejects extending a dirty meld with the top card", () => {
    const s = setupGame({ hands: { 1: "C9" }, pile: "H6", melds: { B: ["H3 JK H5"] } });
    expect(
      errorCode(
        act(s, 1, {
          type: "takeDiscardPile",
          plays: [{ type: "extendMeld", meldId: "m100", cardIds: ["H6a"] }],
        }),
      ),
    ).toBe("TOP_CARD_NOT_CLEAN");
  });

  it("rejects a top card that only reaches a meld through a hand card (the 2♣ between A♣ and 3♣)", () => {
    const s = setupGame({ hands: { 1: "C2 D9 SK" }, pile: "H8 CA", melds: { B: ["C3 C4 C5 C6"] } });
    const bridged = { type: "extendMeld" as const, meldId: "m100", cardIds: ["C2a", "CAa"] };
    expect(errorCode(act(s, 1, { type: "takeDiscardPile", plays: [bridged] }))).toBe("TOP_CARD_NOT_ADJACENT");
    // Laying the 2♣ first in the same take doesn't get around it.
    expect(
      errorCode(
        act(s, 1, {
          type: "takeDiscardPile",
          plays: [
            { type: "extendMeld", meldId: "m100", cardIds: ["C2a"] },
            { type: "extendMeld", meldId: "m100", cardIds: ["CAa"] },
          ],
        }),
      ),
    ).toBe("TOP_CARD_NOT_ADJACENT");
  });

  it("still lets hand cards follow a top card that fits the meld's end on its own", () => {
    const s = setupGame({ hands: { 1: "H9 D9 SK" }, pile: "D8 H8", melds: { B: ["H4 H5 H6 H7"] } });
    const r = act(s, 1, {
      type: "takeDiscardPile",
      plays: [{ type: "extendMeld", meldId: "m100", cardIds: ["H8a", "H9a"] }],
    });
    expect(r.ok).toBe(true);
  });

  it("lets an opened team take the pile by extending a clean meld; the rest goes to hand", () => {
    const s = setupGame({ hands: { 1: "C9" }, pile: "D8 SK H5", melds: { B: ["H2 H3 H4"] } });
    const r = okState(
      act(s, 1, {
        type: "takeDiscardPile",
        plays: [{ type: "extendMeld", meldId: "m100", cardIds: ["H5a"] }],
      }),
    );
    expect(r.round.discardPile).toHaveLength(0);
    expect(ids(r, 1).sort()).toEqual(["C9a", "D8a", "SKa"]);
    expect(r.round.melds.B[0]?.slots).toHaveLength(4);
    expect(r.round.phase).toBe("play");
  });

  it("counts only the top card and hand cards for the opening minimum", () => {
    // Hand meld with top card: Q♠ K♠ + A♠(top) = 35 < 80, even though the pile below is rich.
    const s = setupGame({ hands: { 1: "SQ SK C4" }, pile: "JK JK HA SA" });
    const r = act(s, 1, {
      type: "takeDiscardPile",
      plays: [{ type: "newMeld", cardIds: ["SQa", "SKa", "SAa"] }],
    });
    expect(r.ok ? null : r.error).toEqual({ code: "OPENING_MINIMUM_NOT_MET", needed: 80, got: 35 });
  });

  it("opens the team when the minimum is met with the top card", () => {
    const s = setupGame({ hands: { 1: "S9 S10 SJ SQ SK D4 D5 D6 C2" }, pile: "H4 SA" });
    const r = okState(
      act(s, 1, {
        type: "takeDiscardPile",
        plays: [
          { type: "newMeld", cardIds: ["S9a", "S10a", "SJa", "SQa", "SKa", "SAa"] },
          { type: "newMeld", cardIds: ["D4a", "D5a", "D6a"] },
        ],
      }),
    );
    expect(r.round.opened.B).toBe(true);
    expect(ids(r, 1).sort()).toEqual(["C2a", "H4a"]);
  });
});

describe("the meld that took the pile stays clean this turn (REGRAS §6.2)", () => {
  // Team B already has a clean meld (m100) so a dirty one elsewhere is allowed.
  const taken = () => {
    const s = setupGame({
      hands: { 1: "H5 H6 JK C9 D4 D5 H8" },
      pile: "S10 H7",
      melds: { B: ["C3 C4 C5"] },
    });
    return okState(
      act(s, 1, { type: "takeDiscardPile", plays: [{ type: "newMeld", cardIds: ["H5a", "H6a", "H7a"] }] }),
    );
  };

  it("rejects a wild in that meld in the same turn", () => {
    const s = taken();
    const pileMeld = s.round.pileMeldId as string;
    expect(pileMeld).toBeTruthy();
    expect(
      errorCode(
        act(s, 1, {
          type: "commitTurn",
          plays: [{ type: "extendMeld", meldId: pileMeld, cardIds: ["JK1"] }],
          discard: "C9a",
        }),
      ),
    ).toBe("PILE_MELD_STAYS_CLEAN");
  });

  it("still allows natural cards in that meld and wilds in other melds", () => {
    const s = taken();
    expect(
      errorCode(
        act(s, 1, {
          type: "commitTurn",
          plays: [
            { type: "extendMeld", meldId: s.round.pileMeldId as string, cardIds: ["H8a"] },
            { type: "newMeld", cardIds: ["D4a", "D5a", "JK1"] },
          ],
          discard: "C9a",
        }),
      ),
    ).toBe("ok");
  });

  it("allows the wild on the next turn", () => {
    let s = taken();
    s = okState(act(s, 1, { type: "commitTurn", plays: [], discard: "C9a" }));
    expect(s.round.pileMeldId).toBeNull();
    const meldId = s.round.melds.B.find((m) => m.slots.some((x) => x.card.id === "H7a"))?.id as string;
    s.round.turnSeat = 1;
    s.round.phase = "play";
    expect(
      errorCode(
        act(s, 1, {
          type: "commitTurn",
          plays: [{ type: "extendMeld", meldId, cardIds: ["JK1"] }],
          discard: "D4a",
        }),
      ),
    ).toBe("ok");
  });
});

describe("taking the pile never strands an empty hand", () => {
  it("rejects a take that leaves a single card without a clean canasta", () => {
    const s = setupGame({ hands: { 1: "H4 H5 C9" }, pile: "H6", melds: { B: ["C3 C4 C5"] } });
    expect(
      errorCode(
        act(s, 1, { type: "takeDiscardPile", plays: [{ type: "newMeld", cardIds: ["H4a", "H5a", "H6a"] }] }),
      ),
    ).toBe("MUST_KEEP_A_CARD");
  });

  it("rejects a take that empties the hand without a clean canasta", () => {
    const s = setupGame({ hands: { 1: "H4 H5" }, pile: "H6", melds: { B: ["C3 C4 C5"] } });
    expect(
      errorCode(
        act(s, 1, { type: "takeDiscardPile", plays: [{ type: "newMeld", cardIds: ["H4a", "H5a", "H6a"] }] }),
      ),
    ).toBe("MUST_KEEP_A_CARD");
  });

  it("allows it with a clean canasta, then going out with no discard", () => {
    let s = setupGame({ hands: { 1: "H4 H5" }, pile: "H6", melds: { B: ["C3 C4 C5 C6 C7 C8 C9"] } });
    s = okState(
      act(s, 1, { type: "takeDiscardPile", plays: [{ type: "newMeld", cardIds: ["H4a", "H5a", "H6a"] }] }),
    );
    s = okState(act(s, 1, { type: "commitTurn", plays: [], discard: null }));
    expect(s.history[0]?.reason).toBe("wentOut");
  });
});

describe("a team always keeps a clean meld on the table (REGRAS §4.1)", () => {
  it("rejects laying down only dirty melds", () => {
    const s = setupGame({ hands: { 1: "H3 JK H5 C9 D4" }, phase: "play", opened: { B: true } });
    expect(
      errorCode(
        act(s, 1, {
          type: "commitTurn",
          plays: [{ type: "newMeld", cardIds: ["H3a", "JK1", "H5a"] }],
          discard: "C9a",
        }),
      ),
    ).toBe("NEEDS_CLEAN_MELD");
  });

  it("accepts a dirty meld when a clean one is laid with it or already on the table", () => {
    const s = setupGame({ hands: { 1: "H3 JK H5 C9 C10 CJ D4 S8" }, phase: "play", opened: { B: true } });
    const r = act(s, 1, {
      type: "commitTurn",
      plays: [
        { type: "newMeld", cardIds: ["H3a", "JK1", "H5a"] },
        { type: "newMeld", cardIds: ["C9a", "C10a", "CJa"] },
      ],
      discard: "D4a",
    });
    expect(errorCode(r)).toBe("ok");
  });

  it("rejects dirtying the team's only clean meld", () => {
    const s = setupGame({ hands: { 1: "JK C9 D4" }, phase: "play", melds: { B: ["H3 H4 H5"] } });
    expect(
      errorCode(
        act(s, 1, {
          type: "commitTurn",
          plays: [{ type: "extendMeld", meldId: "m100", cardIds: ["JK1"] }],
          discard: "C9a",
        }),
      ),
    ).toBe("NEEDS_CLEAN_MELD");
  });
});

describe("a dirty canasta stays dirty (REGRAS §4.2)", () => {
  it("keeps the 2 as a wild when the natural card joins a dirty canasta", () => {
    // 3♥ 2♥(as 4♥) 5♥ 6♥ 7♥ 8♥ 9♥ is a dirty canasta; adding 4♥ must not clean it.
    const s = setupGame({
      hands: { 1: "H4 C9 D4" },
      phase: "play",
      melds: { B: ["H3 H2 H5 H6 H7 H8 H9", "C3 C4 C5"] },
    });
    const r = act(s, 1, {
      type: "commitTurn",
      plays: [{ type: "extendMeld", meldId: "m100", cardIds: ["H4a"] }],
      discard: "C9a",
    });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    const meld = r.state.round.melds.B[0]!;
    expect(meld.slots).toHaveLength(8);
    expect(meld.slots.some((slot) => slot.isWild)).toBe(true);
  });

  it("still lets a short dirty meld become clean", () => {
    const s = setupGame({ hands: { 1: "H4 C9 D4" }, phase: "play", melds: { B: ["H3 H2 H5", "C3 C4 C5"] } });
    const r = act(s, 1, {
      type: "commitTurn",
      plays: [{ type: "extendMeld", meldId: "m100", cardIds: ["H4a"] }],
      discard: "C9a",
    });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    expect(r.state.round.melds.B[0]!.slots.some((slot) => slot.isWild)).toBe(false);
  });
});

describe("going out (REGRAS §7)", () => {
  it("needs a clean canasta to empty the hand", () => {
    const s = setupGame({ hands: { 1: "C9" }, phase: "play", melds: { B: ["H3 H4 H5"] } });
    expect(errorCode(act(s, 1, { type: "commitTurn", plays: [], discard: "C9a" }))).toBe("MUST_KEEP_A_CARD");
  });

  it("goes out by discarding the last card and ends the round with scoring", () => {
    const s = setupGame({
      hands: { 1: "C9", 3: "D4 D5", 0: "S5", 2: "HK" },
      phase: "play",
      melds: { B: ["H3 H4 H5 H6 H7 H8 H9"], A: ["C3 C4 C5"] },
    });
    const r = okState(act(s, 1, { type: "commitTurn", plays: [], discard: "C9a" }));
    expect(r.status).toBe("roundOver");
    const summary = r.history[0]!;
    expect(summary.reason).toBe("wentOut");
    expect(summary.wentOutSeat).toBe(1);
    // B: cards 3..7 = 25, 8,9 = 20 → 45 + 500 + 250 (went out) − partner(D4 D5 = 10)
    expect(summary.teams.B.total).toBe(45 + 500 + 250 - 10);
    // A has no clean canasta → −250 flat
    expect(summary.teams.A.total).toBe(-250);
    expect(r.scores).toEqual({ A: -250, B: 785 });
  });

  it("goes out without discarding by laying down every card", () => {
    const s = setupGame({
      hands: { 1: "H9 H10" },
      phase: "play",
      melds: { B: ["H2 H3 H4 H5 H6 H7 H8"] },
    });
    const r = okState(
      act(s, 1, {
        type: "commitTurn",
        plays: [{ type: "extendMeld", meldId: "m100", cardIds: ["H9a", "H10a"] }],
        discard: null,
      }),
    );
    expect(r.history[0]?.reason).toBe("wentOut");
  });
});

describe("stock exhaustion (REGRAS §8.2)", () => {
  const lastCard = () =>
    setupGame({
      hands: { 1: "C9 S4", 2: "HK HQ", 3: "DK DQ", 0: "S5" },
      stock: "D6",
      melds: { B: ["H3 H4 H5 H6 H7 H8 H9"], A: ["C3 C4 C5 C6 C7 C8 JK"] },
    });

  it("lets the next player end the round once the stock is empty, without hand deductions", () => {
    let s = okState(act(lastCard(), 1, { type: "drawFromStock" }));
    s = okState(act(s, 1, { type: "commitTurn", plays: [], discard: "C9a" }));
    // The round goes on: the next player can't draw, but can end it.
    expect(s.status).toBe("playing");
    expect(s.round.turnSeat).toBe(2);
    expect(errorCode(act(s, 2, { type: "drawFromStock" }))).toBe("STOCK_EMPTY");
    s = okState(act(s, 2, { type: "endRound" }));
    expect(s.status).toBe("roundOver");
    expect(s.history[0]?.reason).toBe("stockExhausted");
    expect(s.history[0]?.teams.B.total).toBe(45 + 500);
    expect(s.history[0]?.teams.A.total).toBe(-250);
  });

  it("lets the next player take the pile instead, and the round continues", () => {
    let s = setupGame({
      hands: { 1: "C9 HJ", 2: "HK HQ S8 S9" },
      stock: "D6",
      melds: { A: ["C3 C4 C5 C6 C7 C8 JK"] },
    });
    s = okState(act(s, 1, { type: "drawFromStock" }));
    s = okState(act(s, 1, { type: "commitTurn", plays: [], discard: "HJa" }));
    s = okState(
      act(s, 2, { type: "takeDiscardPile", plays: [{ type: "newMeld", cardIds: ["HJa", "HQa", "HKa"] }] }),
    );
    s = okState(act(s, 2, { type: "commitTurn", plays: [], discard: "S9a" }));
    expect(s.status).toBe("playing");
    expect(s.round.turnSeat).toBe(3);
    expect(s.round.phase).toBe("draw");
  });

  it("only ends the round with the stock empty, at the start of a turn", () => {
    expect(errorCode(act(lastCard(), 1, { type: "endRound" }))).toBe("STOCK_NOT_EMPTY");
  });

  it("gives −250 to both when neither team has a clean canasta", () => {
    let s = setupGame({ hands: { 1: "C9 S4" }, stock: "D6", melds: { B: ["H3 H4 H5"] } });
    s = okState(act(s, 1, { type: "drawFromStock" }));
    s = okState(act(s, 1, { type: "commitTurn", plays: [], discard: "C9a" }));
    s = okState(act(s, 2, { type: "endRound" }));
    expect(s.scores).toEqual({ A: -250, B: -250 });
  });
});

describe("rounds and game end", () => {
  const finishRoundWith = (scores: { A: number; B: number }) => {
    const s = setupGame({
      hands: { 1: "C9" },
      phase: "play",
      scores,
      melds: { B: ["H3 H4 H5 H6 H7 H8 H9"] },
    });
    return okState(act(s, 1, { type: "commitTurn", plays: [], discard: "C9a" }));
  };

  it("starts the next round with the next dealer and new opening minimums", () => {
    const r = finishRoundWith({ A: 2000, B: 2900 });
    expect(errorCode(act(r, 0, { type: "drawFromStock" }))).toBe("GAME_NOT_PLAYING");
    const next = okState(act(r, 0, { type: "startNextRound" }));
    expect(next.round.number).toBe(2);
    expect(next.round.dealer).toBe(1);
    expect(next.round.turnSeat).toBe(2);
    // A: 2000 − 250 = 1750 → 100. B: 2900 + 795 = 3695 → 120.
    expect(next.round.openingMinimum).toEqual({ A: 100, B: 120 });
    expect(next.round.hands.map((h) => h.length)).toEqual([15, 15, 15, 15]);
  });

  it("ends the game when a team reaches 5000", () => {
    const r = finishRoundWith({ A: 1000, B: 4500 });
    expect(r.status).toBe("gameOver");
    expect(r.winner).toBe("B");
  });
});

describe("projectView", () => {
  it("never exposes other hands or the stock", () => {
    const game = createGame("leak");
    const view = projectView(game, 0);
    const json = JSON.stringify(view);
    for (const seat of [1, 2, 3] as const) {
      for (const card of game.round.hands[seat]) {
        // Cards can share rank/suit across copies, so compare exact ids.
        expect(json.includes(`"${card.id}"`)).toBe(false);
      }
    }
    for (const card of game.round.stock) expect(json.includes(`"${card.id}"`)).toBe(false);
    expect(view.hand).toHaveLength(15);
    expect(view.handCounts).toEqual([15, 15, 15, 15]);
    expect(view.stockCount).toBe(46);
  });
});
