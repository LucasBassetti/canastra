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
  actions: StatusAction[];
  stock: PileTarget;
  pile: PileTarget;
  /** The pile accepts a single card dragged from the hand (discard). */
  pileDroppable?: boolean;
};

const TARGET_RING = "rounded-[10px] outline-[3px] outline-offset-2 outline-turn outline-solid";
const LABEL_BASE = "whitespace-nowrap text-[12px] font-bold uppercase tracking-wide";
const LABEL = `${LABEL_BASE} text-white/80`;

/** Middle of the table: stock, a status panel (whose turn, what matters now), discard pile. */
export function CenterStrip(props: CenterStripProps) {
  const { stockCount, discardPile, locked, taking, isMyTurn, stock, pile } = props;
  const visiblePile = taking ? discardPile.slice(0, -1) : discardPile;
  const pileDrop = useDropTarget(DROP_PILE, props.pileDroppable ?? false);
  const top = visiblePile.at(-1) ?? null;

  return (
    <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2.5 px-3 py-1.5">
      <button
        type="button"
        onClick={stock.onPress}
        disabled={!stock.enabled}
        aria-label={stock.label}
        className="flex w-[clamp(72px,22vw,88px)] flex-col items-center gap-1 disabled:cursor-default"
      >
        {/* When it's time to draw, the stock pulses and hops so it's the obvious next tap. */}
        <span className={`relative rounded-[10px] ${stock.enabled ? `${TARGET_RING} draw-cue` : ""}`}>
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
          <span className="rounded-full bg-turn px-3.5 py-0.5 text-[18px] font-extrabold text-ink-black">
            {t.table.yourTurn}
          </span>
        ) : (
          <span className="flex max-w-full items-center gap-2 px-1 text-[17px] font-extrabold">
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-turn" />
            <span className="line-clamp-2 text-balance">{props.waitingFor}</span>
          </span>
        )}
        {props.error ? (
          <p role="alert" className="line-clamp-3 text-[15px] leading-snug font-semibold text-[#ffb4b4]">
            {props.error}
          </p>
        ) : (
          <>
            {props.detail && (
              <p className="line-clamp-2 text-[15px] leading-snug text-pretty text-white/90">
                {props.detail}
              </p>
            )}
            {props.hint && (
              <p className="line-clamp-2 text-[13px] leading-snug text-pretty text-white/65">{props.hint}</p>
            )}
          </>
        )}
        {props.actions.length > 0 && <ActionRow actions={props.actions} />}
      </section>

      <button
        ref={pileDrop.setNodeRef}
        type="button"
        onClick={pile.onPress}
        disabled={!pile.enabled}
        aria-label={pile.label}
        className="flex w-[clamp(72px,22vw,88px)] flex-col items-center gap-1 disabled:cursor-default"
      >
        <span
          className={`relative ${pile.enabled || pileDrop.dragging ? TARGET_RING : ""} ${pileDrop.isOver ? "scale-[1.06]" : ""}`}
        >
          {top === null ? (
            <span className="block h-[86px] w-[62px] rounded-[8px] border-2 border-dashed border-white/40" />
          ) : (
            <>
              {visiblePile.length > 1 && (
                <span aria-hidden="true" className="absolute top-0 left-0 -translate-x-[6px] rotate-[-7deg]">
                  <PlayingCard card={visiblePile.at(-2) ?? null} size="pile" />
                </span>
              )}
              <PlayingCard card={top} size="pile" />
            </>
          )}
        </span>
        {locked && !taking ? (
          <span className={`flex items-center gap-1 ${LABEL_BASE} text-white`}>
            <LockIcon />
            {t.table.discardPileLocked}
          </span>
        ) : (
          <span className={LABEL}>
            {t.table.discardPile} · {discardPile.length}
          </span>
        )}
      </button>
    </div>
  );
}

/**
 * Buttons inside the status panel. With two, the secondary one shrinks to an icon so both fit;
 * its name stays available to screen readers.
 */
function ActionRow({ actions }: { actions: StatusAction[] }) {
  const crowded = actions.length > 1;
  return (
    <div className="mt-0.5 flex w-full items-center justify-center gap-1.5">
      {actions.map((a) => {
        const iconOnly = crowded && !a.primary && a.icon !== undefined;
        return (
          <button
            key={a.label}
            type="button"
            onClick={a.onPress}
            aria-label={iconOnly ? a.label : undefined}
            title={iconOnly ? a.label : undefined}
            // Primary actions are the big yellow call to action; secondary ones stay quiet.
            className={`flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap ${
              a.primary
                ? "h-10 rounded-xl bg-turn px-3.5 text-[16px] font-extrabold text-ink-black"
                : `h-9 rounded-lg text-[14px] font-semibold text-white/75 underline-offset-4 ${
                    iconOnly ? "w-9 bg-white/8" : "px-2 underline"
                  }`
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
