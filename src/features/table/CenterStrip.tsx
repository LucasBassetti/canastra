import type { ReactNode } from "react";
import type { Card } from "../../../engine/cards";
import { t } from "../../i18n/pt-BR";
import { PlayingCard } from "../../ui/PlayingCard";
import { DROP_PILE, useDropTarget } from "./TableDnd";

type PileTarget = { enabled: boolean; onPress: () => void; label: string };

/** A button that applies right now (Pegar o lixo, Bater, Desfazer...). */
export type StatusAction = {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
  icon?: "undo" | "close" | "redraw" | "plus";
};

type CenterStripProps = {
  stockCount: number;
  discardPile: Card[];
  locked: boolean;
  /** While taking the pile the top card sits in the hand, so the pile shows what's under it. */
  taking: boolean;
  isMyTurn: boolean;
  /** "Vez de Maria" when it's someone else's turn. */
  waitingFor: string;
  /** What matters right now (pile verdict, card drawn, last play). */
  detail: ReactNode;
  /** What to tap next, in a smaller line. */
  hint: string | null;
  error: string | null;
  /** Bumps on every error, so repeating the same mistake still shakes. */
  errorCount?: number;
  /** Changes whenever the situation changes (new event, phase, mode): replays the slide-in. */
  statusKey?: string;
  actions: StatusAction[];
  stock: PileTarget;
  pile: PileTarget;
  /** The pile accepts a single card dragged from the hand (discard). */
  pileDroppable?: boolean;
  /** The pile's top card fits our hand and can be taken now: the pile, not the stock, gets the cue. */
  pileFits?: boolean;
};

const TARGET_RING = "rounded-[10px] outline-[3px] outline-offset-2 outline-turn outline-solid";
const FIT_RING = "rounded-[10px] outline-[3px] outline-offset-2 outline-[#4ade80] outline-solid";
const LABEL_BASE = "whitespace-nowrap text-[12px] font-bold uppercase tracking-wide";
const LABEL = `${LABEL_BASE} text-white/80`;

/** Middle of the table: stock, a status panel (whose turn, what matters now), discard pile. */
export function CenterStrip(props: CenterStripProps) {
  const { stockCount, discardPile, locked, taking, isMyTurn, stock, pile } = props;
  const visiblePile = taking ? discardPile.slice(0, -1) : discardPile;
  const pileDrop = useDropTarget(DROP_PILE, props.pileDroppable ?? false);
  const top = visiblePile.at(-1) ?? null;
  // Up to two cards under the top one, drawn as edges peeking above it.
  const under = visiblePile.slice(-3, -1);

  // A big call to action (Pegar lixo, Bater) gets its own full-width row under the strip:
  // the status panel is too narrow for it on small phones.
  const wideActions = props.actions.some((a) => a.primary);
  return (
    <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2.5 gap-y-2 px-3 py-1.5">
      <button
        type="button"
        onClick={stock.onPress}
        disabled={!stock.enabled}
        aria-label={stock.label}
        className="flex w-[clamp(72px,22vw,88px)] flex-col items-center gap-1 disabled:cursor-default"
      >
        {/* When it's time to draw, the stock pulses and hops so it's the obvious next tap. */}
        <span
          data-fly="stock"
          className={`relative rounded-[10px] ${stock.enabled ? `${TARGET_RING} ${props.pileFits ? "" : "draw-cue"}` : ""}`}
        >
          <PlayingCard card={null} size="pile" />
          <span className="absolute -right-2 -bottom-2 grid min-w-8 place-items-center rounded-full border-2 border-felt-950 bg-white px-1.5 text-[16px] font-extrabold text-ink-black tabular-nums">
            {stockCount}
          </span>
        </span>
        <span className={stock.enabled ? `${LABEL_BASE} text-turn` : LABEL}>
          {stock.enabled ? t.table.drawLabel : t.table.stock}
        </span>
      </button>

      <section
        aria-live="polite"
        className="relative flex min-h-[92px] min-w-0 flex-col items-center justify-center gap-1 rounded-2xl bg-felt-950/55 px-3 py-2 text-center shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]"
      >
        {isMyTurn ? (
          <span className="turn-pop rounded-full bg-turn px-3.5 py-0.5 text-[18px] font-extrabold text-ink-black">
            {t.table.yourTurn}
          </span>
        ) : (
          <span
            key={props.waitingFor}
            className="status-swap flex max-w-full items-center gap-2 px-1 text-[17px] font-extrabold"
          >
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-turn" />
            <span className="line-clamp-2 text-balance">{props.waitingFor}</span>
          </span>
        )}
        {props.error ? (
          // Keyed by message so the same error repeated shakes again.
          <p
            key={`${props.error}-${props.errorCount ?? 0}`}
            role="alert"
            className="shake line-clamp-3 text-[15px] leading-snug font-semibold text-[#ffb4b4]"
          >
            {props.error}
          </p>
        ) : (
          // Re-keyed whenever the situation changes so the new text slides in.
          <div key={props.statusKey} className="status-swap flex flex-col items-center gap-1">
            {props.detail && (
              <p className="line-clamp-2 text-[15px] leading-snug text-pretty text-white/90">
                {props.detail}
              </p>
            )}
            {props.hint && (
              <p className="line-clamp-2 text-[13px] leading-snug text-pretty text-white/65">{props.hint}</p>
            )}
          </div>
        )}
        {props.actions.length > 0 && !wideActions && <ActionRow actions={props.actions} />}
      </section>

      <button
        ref={pileDrop.setNodeRef}
        type="button"
        onClick={pile.onPress}
        disabled={!pile.enabled}
        aria-label={pile.label}
        className="flex w-[clamp(72px,22vw,88px)] flex-col items-center gap-1 disabled:cursor-default"
      >
        {/* A straight stack: cards underneath show as thin edges on top, so the ring around
            the pile is a clean rectangle (a tilted card used to poke out of it). */}
        <span
          data-fly="pile"
          className={`relative block rounded-[10px] ${under.length === 2 ? "pt-[8px]" : under.length === 1 ? "pt-[4px]" : ""} ${
            props.pileFits ? `${FIT_RING} pile-cue` : pile.enabled || pileDrop.fits ? TARGET_RING : ""
          } ${pileDrop.isOver ? "scale-[1.06]" : ""}`}
        >
          {top === null ? (
            <span className="block h-[86px] w-[62px] rounded-[8px] border-2 border-dashed border-white/40" />
          ) : (
            <>
              {under.map((card, i) => (
                <span
                  key={card.id}
                  aria-hidden="true"
                  className="absolute left-0 brightness-[0.82]"
                  style={{ top: `${i * 4}px` }}
                >
                  <PlayingCard card={card} size="pile" />
                </span>
              ))}
              {/* Keyed by card so a newly discarded card that fits replays the pop. */}
              <span key={top.id} className={`relative block ${props.pileFits ? "pile-pop" : ""}`}>
                <PlayingCard card={top} size="pile" />
              </span>
            </>
          )}
        </span>
        {locked && !taking ? (
          <span className={`flex items-center gap-1 ${LABEL_BASE} text-white`}>
            <LockIcon />
            {t.table.discardPileLocked}
          </span>
        ) : props.pileFits ? (
          <span className={`${LABEL_BASE} text-[#4ade80]`}>
            {t.table.takeLabel} · {discardPile.length}
          </span>
        ) : (
          <span className={LABEL}>
            {t.table.discardPile} · {discardPile.length}
          </span>
        )}
      </button>
      {wideActions && (
        <div className="col-span-3">
          <ActionRow actions={props.actions} />
        </div>
      )}
    </div>
  );
}

/**
 * Status buttons. With two, the secondary one shrinks to an icon; its name stays available to
 * screen readers.
 */
function ActionRow({ actions }: { actions: StatusAction[] }) {
  const crowded = actions.length > 1;
  return (
    <div className="flex w-full items-center justify-center gap-2">
      {actions.map((a) => {
        const iconOnly = crowded && !a.primary && a.icon !== undefined;
        return (
          <button
            key={a.label}
            type="button"
            onClick={a.onPress}
            disabled={a.disabled}
            aria-label={iconOnly ? a.label : undefined}
            title={iconOnly ? a.label : undefined}
            // Primary actions are the big yellow call to action (grey while not allowed yet);
            // secondary ones are a quiet square of the same height, or a text link when alone.
            className={`flex items-center justify-center gap-1.5 whitespace-nowrap transition-[scale] duration-100 active:scale-[0.96] ${
              a.primary
                ? `h-12 min-w-0 flex-1 rounded-xl px-3 text-[18px] font-extrabold ${
                    a.disabled ? "bg-white/12 text-white/45" : "bg-turn text-ink-black"
                  }`
                : iconOnly
                  ? "size-12 shrink-0 rounded-xl bg-white/10 text-white/90 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.14)]"
                  : "h-9 shrink-0 rounded-lg px-2 text-[14px] font-semibold text-white/75 underline underline-offset-4"
            }`}
          >
            {a.icon && <ActionIcon icon={a.icon} />}
            {!iconOnly && a.label}
          </button>
        );
      })}
    </div>
  );
}

function ActionIcon({ icon }: { icon: NonNullable<StatusAction["icon"]> }) {
  const paths = {
    undo: "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11",
    close: "M6 6l12 12M18 6 6 18",
    redraw: "M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4",
    plus: "M12 5v14M5 12h14",
  };
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[icon]} />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" />
    </svg>
  );
}
