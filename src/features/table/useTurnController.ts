import { useEffect, useState } from "react";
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

export type ActionButton = {
  label: string;
  onPress: () => void;
  kind: "primary" | "secondary";
  disabled?: boolean;
};

export type TurnController = {
  isMyTurn: boolean;
  hand: Card[];
  ourMelds: Meld[];
  stagedMeldIds: ReadonlySet<string>;
  selectedIds: ReadonlySet<CardId>;
  pileCardId: CardId | null;
  hint: string;
  error: string | null;
  buttons: ActionButton[];
  extraButton: ActionButton | null;
  busy: boolean;
  toggleCard: (id: CardId) => void;
  pressMeld: (meldId: string) => void;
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
  const [error, setError] = useState<string | null>(null);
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

  const team = view.team;
  const isMyTurn = view.status === "playing" && view.turn.seat === view.seat;
  const top = view.discardPile.at(-1) ?? null;
  const taking = mode === "takingPile" && top !== null;
  const baseHand = taking ? [...view.hand, top] : view.hand;
  const opened = view.opened[team];
  const minimum = view.openingMinimum[team];

  const context = (hand: readonly Card[], skipMinimum: boolean): PlayContext => {
    let n = 0;
    return {
      hand,
      melds: view.melds[team],
      opened: skipMinimum || opened,
      openingMinimum: minimum,
      newMeldId: () => `${STAGED_PREFIX}${++n}`,
    };
  };

  const resolvedPreview = resolvePlays(context(baseHand, true), staged);
  const preview = resolvedPreview.ok
    ? resolvedPreview.value
    : { hand: [...baseHand], melds: [...view.melds[team]], laidPoints: 0, resolved: [] };

  const stagedMeldIds = new Set(preview.resolved.filter((r) => r.type === "laidDown").map((r) => r.meldId));

  const fail = (e: RuleError | string) => setError(typeof e === "string" ? e : messageForCode(e));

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

  const selectedCards = preview.hand.filter((c) => selected.has(c.id));

  const layDown = () => {
    if (!arrangeMeld(selectedCards)) return fail({ code: "INVALID_MELD", cardIds: [] });
    stage([...staged, { type: "newMeld", cardIds: selectedCards.map((c) => c.id) }]);
  };

  const pressMeld = (meldId: string) => {
    if (!isMyTurn || selected.size === 0 || (view.turn.phase !== "play" && !taking)) return;
    const ids = selectedCards.map((c) => c.id);
    if (meldId.startsWith(STAGED_PREFIX)) {
      // Adding to a meld staged this turn: merge into that newMeld play.
      const index = Number(meldId.slice(STAGED_PREFIX.length)) - 1;
      let seen = -1;
      const next = staged.map((p) => {
        if (p.type !== "newMeld") return p;
        seen++;
        return seen === index ? { ...p, cardIds: [...p.cardIds, ...ids] } : p;
      });
      return stage(next);
    }
    stage([...staged, { type: "extendMeld", meldId, cardIds: ids }]);
  };

  const undo = () => {
    setError(null);
    setSelected(new Set());
    setStaged((s) => s.slice(0, -1));
  };

  const commit = (discard: CardId | null) => {
    const r = resolveTurnEnd(context(view.hand, false), staged, discard);
    if (!r.ok) return fail(r.error);
    const action: Action = { type: "commitTurn", plays: staged, discard };
    if (r.value.wentOut) setGoOutPending(action);
    else void run(action);
  };

  const confirmTake = () => {
    if (!top) return;
    const r = resolveTakeDiscardPile(context(view.hand, false), view.discardPile, staged);
    if (!r.ok) return fail(r.error);
    void run({ type: "takeDiscardPile", plays: staged });
  };

  // ------------------------------------------------------------ hint + buttons
  const laidCardPoints = preview.laidPoints;
  let hint: string;
  let buttons: ActionButton[] = [];
  let extraButton: ActionButton | null = null;
  const canLayDown = selected.size >= 3;
  const topName = top ? t.cardName(top.rank, top.suit) : "";

  if (!isMyTurn) {
    hint = "";
  } else if (view.turn.phase === "draw" && !taking) {
    hint = t.hints.drawFirst;
    buttons = [
      { label: t.actions.draw, kind: "primary", onPress: () => void run({ type: "drawFromStock" }) },
      {
        label: t.actions.takeDiscardPile,
        kind: "secondary",
        disabled: !top || view.discardPileLocked,
        onPress: () => {
          if (!top) return;
          setMode("takingPile");
          setSelected(new Set([top.id]));
          setError(null);
        },
      },
    ];
  } else if (taking) {
    hint = opened ? t.hints.takePile(topName) : t.hints.takePileOpening(topName, minimum);
    if (!opened && laidCardPoints > 0) hint = t.hints.openingMinimum(minimum, laidCardPoints);
    buttons = [
      {
        label: t.actions.cancel,
        kind: "secondary",
        onPress: () => {
          setMode("idle");
          setStaged([]);
          setSelected(new Set());
          setError(null);
        },
      },
      { label: t.actions.layDown, kind: "primary", disabled: !canLayDown, onPress: layDown },
      { label: t.actions.confirmTake, kind: "primary", disabled: staged.length === 0, onPress: confirmTake },
    ];
  } else {
    const emptyHand = preview.hand.length === 0;
    const canGoOut = hasCleanCanasta(preview.melds);
    hint = !opened
      ? t.hints.openingMinimum(minimum, laidCardPoints)
      : emptyHand && canGoOut
        ? t.hints.canGoOut
        : selected.size > 0
          ? t.hints.selected
          : t.hints.selectToLayDown;
    buttons = [
      { label: t.actions.undo, kind: "secondary", disabled: staged.length === 0, onPress: undo },
      { label: t.actions.layDown, kind: "primary", disabled: !canLayDown, onPress: layDown },
      emptyHand
        ? { label: t.actions.goOut, kind: "primary", disabled: !canGoOut, onPress: () => commit(null) }
        : {
            label: t.actions.discard,
            kind: "primary",
            disabled: selected.size !== 1,
            onPress: () => commit([...selected][0] as CardId),
          },
    ];
    if (view.turn.canRedraw && staged.length === 0) {
      extraButton = {
        label: t.actions.redraw,
        kind: "secondary",
        onPress: () => void run({ type: "redrawFirstCard" }),
      };
    }
  }
  if (busy) buttons = buttons.map((b) => ({ ...b, disabled: true }));

  return {
    isMyTurn,
    hand: preview.hand,
    ourMelds: preview.melds,
    stagedMeldIds,
    selectedIds: selected,
    pileCardId: taking ? top.id : null,
    hint,
    error,
    buttons,
    extraButton,
    busy,
    toggleCard,
    pressMeld,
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
