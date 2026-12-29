import { useEffect, useMemo, useState } from "react";
import { analyzeTake, maxOpeningPoints, type TakeAnalysis } from "../../../bot/suggest";
import type { Card, CardId } from "../../../engine/cards";
import { arrangeMeld, type Meld } from "../../../engine/melds";
import {
  type PlayContext,
  resolvePlays,
  resolveTakeDiscardPile,
  resolveTurnEnd,
} from "../../../engine/plays";
import { hasCleanCanasta } from "../../../engine/scoring";
import type { Action, Play, RuleError } from "../../../engine/types";
import type { PlayerView } from "../../../engine/view";
import { t } from "../../i18n/pt-BR";
import { messageForCode } from "../../lib/errors";

export const STAGED_PREFIX = "new-";

export type TurnController = {
  isMyTurn: boolean;
  /** Taking the discard pile: the top card sits in the hand until the take is confirmed. */
  taking: boolean;
  hand: Card[];
  ourMelds: Meld[];
  stagedMeldIds: ReadonlySet<string>;
  selectedIds: ReadonlySet<CardId>;
  pileCardId: CardId | null;
  /** Card just drawn from the stock this turn. */
  drawnCardId: CardId | null;
  /** Whether the top of the discard pile works for us (shown on the pile and in hints). */
  takeAnalysis: TakeAnalysis;
  /** Before the team opens: the most points the hand can open with (through the pile when it fits). */
  maxOpening: number | null;
  /** Before the team opens: points laid down this turn (pile card included) against the minimum. */
  opening: { laid: number; need: number } | null;
  /** Plays laid down this turn but not sent yet (shared live with the table). */
  stagedPlays: Play[];
  hint: string;
  error: string | null;
  /** Counts errors shown, so the same message twice still replays its shake. */
  errorCount: number;
  busy: boolean;
  can: {
    draw: boolean;
    takePile: boolean;
    discard: boolean;
    layDown: boolean;
    extend: boolean;
    undo: boolean;
    goOut: boolean;
    confirmTake: boolean;
    /** Stock empty at the start of the turn: the round can be ended. */
    endRound: boolean;
  };
  toggleCard: (id: CardId) => void;
  selectCards: (ids: CardId[]) => void;
  draw: () => void;
  startTakePile: () => void;
  confirmTake: () => void;
  cancelTake: () => void;
  discardSelected: () => void;
  layDownSelected: () => void;
  pressMeld: (meldId: string) => void;
  /** Takes a meld staged this turn back into the hand. */
  takeBackMeld: (meldId: string) => void;
  /** Our melds (including ones staged this turn) that take every selected card. */
  fittingMeldIds: ReadonlySet<string>;
  /** Whether these cards can go into this meld right now. */
  fitsMeld: (meldId: string, cardIds: CardId[]) => boolean;
  /** Whether these cards form a new meld on their own. */
  formsMeld: (cardIds: CardId[]) => boolean;
  /** Drag and drop: the same moves with explicit cards instead of the selection. */
  addCardsToMeld: (meldId: string, cardIds: CardId[]) => void;
  layDownCards: (cardIds: CardId[]) => void;
  discardCard: (cardId: CardId) => void;
  undo: () => void;
  goOut: () => void;
  endRound: () => void;
  confirmGoOut: { open: boolean; confirm: () => void; cancel: () => void };
};

type Mode = "idle" | "takingPile";

/**
 * Local turn state: selection and staged plays validated by the engine in the browser,
 * sent to the server in one action when the player confirms.
 */
export function useTurnController(
  view: PlayerView,
  send: (action: Action) => Promise<string | null>,
): TurnController {
  const [selected, setSelected] = useState<ReadonlySet<CardId>>(new Set());
  const [staged, setStaged] = useState<Play[]>([]);
  const [mode, setMode] = useState<Mode>("idle");
  const [error, setErrorText] = useState<string | null>(null);
  const [errorCount, setErrorCount] = useState(0);
  const setError = (message: string | null) => {
    setErrorText(message);
    if (message) setErrorCount((n) => n + 1);
  };
  const [busy, setBusy] = useState(false);
  const [goOutPending, setGoOutPending] = useState<Action | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset local turn state whenever the server state moves on
  useEffect(() => {
    setSelected(new Set());
    setStaged([]);
    setMode("idle");
    setError(null);
    setGoOutPending(null);
  }, [view.version]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the analysis only changes with the server state
  const takeAnalysis = useMemo(() => analyzeTake(view), [view.version, view.seat]);
  const team = view.team;
  const isMyTurn = view.status === "playing" && view.turn.seat === view.seat;
  const top = view.discardPile.at(-1) ?? null;
  const taking = mode === "takingPile" && top !== null;
  const baseHand = taking ? [...view.hand, top] : view.hand;
  const opened = view.opened[team];
  const minimum = view.openingMinimum[team];
  const drawPhase = isMyTurn && view.turn.phase === "draw";
  const playPhase = isMyTurn && view.turn.phase === "play";
  // biome-ignore lint/correctness/useExhaustiveDependencies: only changes with the server state
  const maxOpening = useMemo(() => maxOpeningPoints(view, drawPhase), [view.version, view.seat]);

  const context = (hand: readonly Card[], skipMinimum: boolean): PlayContext => {
    let n = 0;
    return {
      hand,
      melds: view.melds[team],
      opened: skipMinimum || opened,
      openingMinimum: minimum,
      pileMeldId: view.turn.pileMeldId,
      newMeldId: () => `${STAGED_PREFIX}${++n}`,
    };
  };

  const resolvedPreview = resolvePlays(context(baseHand, true), staged);
  const preview = resolvedPreview.ok
    ? resolvedPreview.value
    : { hand: [...baseHand], melds: [...view.melds[team]], laidPoints: 0, resolved: [] };
  const stagedMeldIds = new Set(preview.resolved.filter((r) => r.type === "laidDown").map((r) => r.meldId));
  const selectedCards = preview.hand.filter((c) => selected.has(c.id));

  const fail = (e: RuleError) => setError(messageForCode(e));

  const run = async (action: Action) => {
    setBusy(true);
    setError(null);
    const message = await send(action);
    setBusy(false);
    if (message) setError(message);
  };

  const stage = (next: Play[]) => {
    const r = resolvePlays(context(baseHand, true), next);
    if (!r.ok) return fail(r.error);
    setStaged(next);
    setSelected(new Set());
    setError(null);
  };

  const toggleCard = (id: CardId) => {
    if (!isMyTurn || busy) return;
    setError(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const formsMeld = (cardIds: CardId[]) => {
    const cards = preview.hand.filter((c) => cardIds.includes(c.id));
    return cards.length >= 3 && arrangeMeld(cards) !== null;
  };

  const layDownCards = (cardIds: CardId[]) => {
    if (!(playPhase || taking)) return;
    if (!formsMeld(cardIds)) return fail({ code: "INVALID_MELD", cardIds: [] });
    stage([
      ...staged,
      { type: "newMeld", cardIds: preview.hand.filter((c) => cardIds.includes(c.id)).map((c) => c.id) },
    ]);
  };
  const layDownSelected = () => layDownCards(selectedCards.map((c) => c.id));

  /** The staged plays with these cards added to a meld (merged into it if it was staged this turn). */
  const withCardsIn = (meldId: string, ids: CardId[]): Play[] => {
    if (!meldId.startsWith(STAGED_PREFIX)) return [...staged, { type: "extendMeld", meldId, cardIds: ids }];
    const index = Number(meldId.slice(STAGED_PREFIX.length)) - 1;
    let seen = -1;
    return staged.map((p) => {
      if (p.type !== "newMeld") return p;
      seen++;
      return seen === index ? { ...p, cardIds: [...p.cardIds, ...ids] } : p;
    });
  };

  const fitsMeld = (meldId: string, ids: CardId[]) =>
    (playPhase || taking) &&
    ids.length > 0 &&
    resolvePlays(context(baseHand, true), withCardsIn(meldId, ids)).ok;

  const addCardsToMeld = (meldId: string, ids: CardId[]) => {
    if (!(playPhase || taking) || ids.length === 0) return;
    stage(withCardsIn(meldId, ids));
  };

  const pressMeld = (meldId: string) => {
    if (!(playPhase || taking)) return;
    if (selected.size === 0) {
      // Tapping a meld staged this turn takes it back into the hand.
      if (meldId.startsWith(STAGED_PREFIX)) removeStagedMeld(Number(meldId.slice(STAGED_PREFIX.length)) - 1);
      return;
    }
    addCardsToMeld(
      meldId,
      selectedCards.map((c) => c.id),
    );
  };

  /** Drops the n-th newMeld play staged this turn; its cards go back to the hand. */
  const removeStagedMeld = (index: number) => {
    let seen = -1;
    const next = staged.filter((p) => {
      if (p.type !== "newMeld") return true;
      seen++;
      return seen !== index;
    });
    setStaged(next);
    setError(null);
  };

  const undo = () => {
    setError(null);
    setSelected(new Set());
    setStaged((s) => s.slice(0, -1));
  };

  // The round's first player may throw the drawn card away and draw another (REGRAS §5.1):
  // discarding that card does it, with no separate step.
  const swapsFirstCard = playPhase && view.turn.canRedraw && staged.length === 0 && view.stockCount > 0;

  const commit = (discard: CardId | null) => {
    if (swapsFirstCard && discard !== null && discard === view.turn.drawnCardId) {
      return void run({ type: "redrawFirstCard" });
    }
    const r = resolveTurnEnd(context(view.hand, false), staged, discard);
    if (!r.ok) return fail(r.error);
    const action: Action = { type: "commitTurn", plays: staged, discard };
    if (r.value.wentOut) setGoOutPending(action);
    else void run(action);
  };

  const startTakePile = () => {
    if (!top) return;
    if (view.discardPileLocked) return fail({ code: "DISCARD_PILE_LOCKED" });
    if (takeAnalysis.kind !== "fits") return;
    // Start from a ready-made legal take; the player can undo and build their own.
    setMode("takingPile");
    setError(null);
    setStaged(takeAnalysis.plays);
    setSelected(new Set());
  };

  const cancelTake = () => {
    setMode("idle");
    setStaged([]);
    setSelected(new Set());
    setError(null);
  };

  const takeCheck =
    taking && staged.length > 0
      ? resolveTakeDiscardPile(context(view.hand, false), view.discardPile, staged)
      : null;

  const confirmTake = () => {
    const r = resolveTakeDiscardPile(context(view.hand, false), view.discardPile, staged);
    if (!r.ok) return fail(r.error);
    void run({ type: "takeDiscardPile", plays: staged });
  };

  const selectedIdList = selectedCards.map((c) => c.id);
  const fittingMeldIds = new Set(
    selectedIdList.length > 0 && !busy
      ? preview.melds.filter((m) => fitsMeld(m.id, selectedIdList)).map((m) => m.id)
      : [],
  );
  const selectionFormsMeld = formsMeld(selectedIdList);

  const emptyHand = preview.hand.length === 0;
  const can = {
    draw: drawPhase && !taking && !busy && view.stockCount > 0,
    // Only when the top card actually fits: otherwise the pile can't be taken anyway.
    takePile: drawPhase && !taking && !busy && takeAnalysis.kind === "fits",
    discard: playPhase && !busy && selected.size === 1,
    layDown: (playPhase || taking) && !busy && selectionFormsMeld,
    extend: (playPhase || taking) && !busy && selected.size >= 1,
    undo: (playPhase || taking) && !busy && staged.length > 0,
    goOut: playPhase && !busy && emptyHand && hasCleanCanasta(preview.melds),
    confirmTake: taking && !busy && takeCheck?.ok === true,
    endRound: drawPhase && !taking && !busy && view.stockCount === 0,
  };

  // ------------------------------------------------------------------ hint
  const topName = top ? t.cardName(top.rank, top.suit) : "";
  let hint = "";
  if (drawPhase && !taking) {
    // The status panel says whether the pile fits; the footer only says what to tap.
    if (view.stockCount === 0)
      hint = takeAnalysis.kind === "fits" ? t.hints.stockOutTake : t.hints.stockOutEnd;
    else hint = takeAnalysis.kind === "fits" ? t.hints.tapPileOrStock : t.hints.tapStock;
  } else if (taking) {
    if (staged.length === 0) hint = t.hints.takePile(topName);
    else if (takeCheck?.ok) hint = t.hints.confirmTake;
    else if (takeCheck?.error.code === "OPENING_MINIMUM_NOT_MET")
      hint = t.hints.needMorePoints(minimum - preview.laidPoints);
    else if (takeCheck) hint = messageForCode(takeCheck.error);
  } else if (playPhase) {
    if (can.goOut) hint = t.hints.canGoOut;
    else if (selected.size === 0) hint = t.hints.selectCards;
    else if (swapsFirstCard && selected.size === 1 && selected.has(view.turn.drawnCardId ?? ""))
      hint = t.hints.swapFirstCard;
    else {
      const fits = fittingMeldIds.size > 0;
      if (selected.size === 1) hint = fits ? t.hints.oneSelectedFits : t.hints.oneSelected;
      else if (selectionFormsMeld) hint = fits ? t.hints.newMeldOrFits : t.hints.newMeld;
      else hint = fits ? t.hints.tapMarkedMeld : t.hints.noFit;
    }
  }

  return {
    isMyTurn,
    taking,
    hand: preview.hand,
    ourMelds: preview.melds,
    stagedMeldIds,
    selectedIds: selected,
    pileCardId: taking ? top.id : null,
    drawnCardId: playPhase ? view.turn.drawnCardId : null,
    takeAnalysis,
    stagedPlays: staged,
    maxOpening,
    opening:
      !opened && (taking || playPhase) && staged.length > 0
        ? { laid: preview.laidPoints, need: minimum }
        : null,
    fittingMeldIds,
    fitsMeld,
    formsMeld,
    hint,
    error,
    errorCount,
    busy,
    can,
    toggleCard,
    selectCards: (ids) => {
      if (!isMyTurn || busy) return;
      setError(null);
      setSelected(new Set(ids));
    },
    draw: () => void run({ type: "drawFromStock" }),
    startTakePile,
    confirmTake,
    cancelTake,
    discardSelected: () => commit([...selected][0] as CardId),
    layDownSelected,
    pressMeld,
    takeBackMeld: (meldId) => {
      if (meldId.startsWith(STAGED_PREFIX)) removeStagedMeld(Number(meldId.slice(STAGED_PREFIX.length)) - 1);
    },
    addCardsToMeld,
    layDownCards,
    discardCard: (cardId) => {
      if (playPhase && !busy) commit(cardId);
    },
    undo,
    goOut: () => commit(null),
    endRound: () => void run({ type: "endRound" }),
    confirmGoOut: {
      open: goOutPending !== null,
      confirm: () => {
        if (goOutPending) void run(goOutPending);
        setGoOutPending(null);
      },
      cancel: () => setGoOutPending(null),
    },
  };
}
