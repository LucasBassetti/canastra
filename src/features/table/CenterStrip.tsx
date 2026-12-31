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
  icon?: "undo" | "close" | "plus";
  /** Keep the label next to the icon even beside a primary action (a way back people must find). */
  labeled?: boolean;
};

type CenterStripProps = {
  /** A thin strip instead of the full middle: small cards, one line of status, the same taps. */
  slim?: boolean;
  stockCount: number;
  discardPile: Card[];
  locked: boolean;
  /** While taking the pile the top card sits in the hand, so the pile shows what's under it. */
  taking: boolean;
  isMyTurn: boolean;
  /** Whose turn it is, when it isn't ours: "Vez de Maria". */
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
  const previous = visiblePile.at(-2) ?? null;

  // A big call to action (Pegar lixo, Bater) gets its own full-width row under the strip:
  // the status panel is too narrow for it on small phones.
  const wideActions = props.actions.some((a) => a.primary);
  if (props.slim) {
    return (
      <SlimStrip
        {...props}
        top={top}
        pileCount={discardPile.length}
        pileRef={pileDrop.setNodeRef}
        pileRing={
          props.pileFits
            ? `${FIT_RING} pile-cue`
            : pile.enabled || pileDrop.fits
              ? `${TARGET_RING} ${pileDrop.isOver ? "scale-[1.06]" : ""}`
              : ""
        }
      />
    );
  }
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
          {stockCount === 0 ? (
            // The stock ran out: an empty spot. On our turn it's where we end the round.
            <span
              className={`flex h-[86px] w-[62px] flex-col items-center justify-center gap-1 rounded-[8px] border-2 border-dashed ${
                stock.enabled ? "border-turn bg-turn/15 text-turn" : "border-white/40"
              }`}
            >
              {stock.enabled && (
                <>
                  <EndRoundIcon />
                  <span className="text-[12px] leading-none font-extrabold">{t.table.endLabelShort}</span>
                </>
              )}
            </span>
          ) : (
            <CardStack count={stockCount} cardsPerLayer={5}>
              <PlayingCard card={null} size="pile" />
            </CardStack>
          )}
          {stockCount > 0 && (
            <span className="absolute -right-2 -bottom-2 grid min-w-8 place-items-center rounded-full border-2 border-felt-950 bg-white px-1.5 text-[16px] font-extrabold text-ink-black tabular-nums">
              {stockCount}
            </span>
          )}
        </span>
        <span className={stock.enabled ? `${LABEL_BASE} text-turn` : LABEL}>
          {stock.enabled ? (stockCount === 0 ? t.table.endLabel : t.table.drawLabel) : t.table.stock}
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
          // One line when it fits; a long name moves whole to a second line, never split.
          <p
            key={props.waitingFor}
            className="status-swap flex max-w-full flex-wrap justify-center gap-x-[0.25em] text-[17px] leading-tight font-extrabold"
          >
            <span>{t.table.turnOf}</span> <span className="max-w-full truncate">{props.waitingFor}</span>
          </p>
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
        {/* The pile gets thicker as it grows (see CardStack), so its size reads at a glance. */}
        <span
          data-fly="pile"
          className={`relative block rounded-[10px] ${
            props.pileFits ? `${FIT_RING} pile-cue` : pile.enabled || pileDrop.fits ? TARGET_RING : ""
          } ${pileDrop.isOver ? "scale-[1.06]" : ""}`}
        >
          {top === null ? (
            <span className="block h-[86px] w-[62px] rounded-[8px] border-2 border-dashed border-white/40" />
          ) : (
            <CardStack count={visiblePile.length} cardsPerLayer={3}>
              <span className="relative block">
                {/* The card underneath: what shows while a new discard is still flying in. */}
                {previous && (
                  <span aria-hidden="true" className="absolute inset-0">
                    <PlayingCard card={previous} size="pile" />
                  </span>
                )}
                {/* Keyed by card so a newly discarded card that fits replays the pop. */}
                <span
                  key={top.id}
                  data-pile-top
                  className={`relative block ${props.pileFits ? "pile-pop" : ""}`}
                >
                  <PlayingCard card={top} size="pile" />
                </span>
              </span>
            </CardStack>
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
 * The middle of the table while a side is enlarged: the stock and the pile stay on screen and work
 * the same, in a third of the height.
 */
function SlimStrip({
  stockCount,
  stock,
  pile,
  pileFits,
  locked,
  taking,
  isMyTurn,
  waitingFor,
  detail,
  error,
  errorCount,
  statusKey,
  actions,
  top,
  pileCount,
  pileRef,
  pileRing,
}: CenterStripProps & {
  top: Card | null;
  pileCount: number;
  pileRef: (el: HTMLElement | null) => void;
  pileRing: string;
}) {
  const cardButton = "grid min-h-[59px] w-[60px] place-items-center disabled:cursor-default";
  const badge =
    "absolute -bottom-1.5 grid h-[24px] min-w-[26px] place-items-center rounded-full border-2 border-felt-950 bg-white px-1 text-[14px] font-extrabold text-ink-black tabular-nums";
  return (
    <div className="slim-strip grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-1.5 px-2.5 py-0.5">
      <button
        type="button"
        onClick={stock.onPress}
        disabled={!stock.enabled}
        aria-label={stock.label}
        className={cardButton}
      >
        <span
          data-fly="stock"
          className={`relative ${stock.enabled ? `${TARGET_RING} ${pileFits ? "" : "draw-cue"}` : ""}`}
        >
          {stockCount === 0 ? (
            <span
              className={`grid h-[53px] w-[38px] place-items-center rounded-[6px] border-2 border-dashed ${
                stock.enabled ? "border-turn bg-turn/15 text-turn" : "border-white/40"
              }`}
            >
              {stock.enabled && <EndRoundIcon />}
            </span>
          ) : (
            <>
              <PlayingCard card={null} size="mini" />
              <span className={`${badge} -right-3`}>{stockCount}</span>
            </>
          )}
        </span>
      </button>
      <section
        aria-live="polite"
        className="flex min-h-[53px] min-w-0 flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 rounded-2xl bg-felt-950/55 px-2.5 py-1 text-center shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]"
      >
        {error ? (
          <p
            key={`${error}-${errorCount ?? 0}`}
            role="alert"
            className="shake line-clamp-2 text-[15px] leading-snug font-semibold text-[#ffb4b4]"
          >
            {error}
          </p>
        ) : (
          <>
            {isMyTurn ? (
              <span className="rounded-full bg-turn px-3 py-0.5 text-[17px] font-extrabold text-ink-black">
                {t.table.yourTurn}
              </span>
            ) : (
              <p className="max-w-full truncate text-[16px] leading-tight font-extrabold">
                {t.table.turnOf} {waitingFor}
              </p>
            )}
            {detail && (
              <div
                key={statusKey}
                className="status-swap line-clamp-2 text-[15px] leading-tight text-white/90"
              >
                {detail}
              </div>
            )}
          </>
        )}
      </section>
      <button
        ref={pileRef}
        type="button"
        onClick={pile.onPress}
        disabled={!pile.enabled}
        aria-label={pile.label}
        className={cardButton}
      >
        <span data-fly="pile" className={`relative ${pileRing}`}>
          {top === null ? (
            <span className="block h-[53px] w-[38px] rounded-[6px] border-2 border-dashed border-white/40" />
          ) : (
            <span data-pile-top className="block">
              <PlayingCard card={top} size="mini" />
            </span>
          )}
          <span className={`${badge} -right-3`}>
            {locked && !taking ? (
              <>
                <LockIcon />
                <span className="sr-only">{t.table.discardPileLocked}</span>
              </>
            ) : (
              pileCount
            )}
          </span>
        </span>
      </button>
      {actions.length > 0 && (
        <div className="col-span-3">
          <ActionRow actions={actions} />
        </div>
      )}
    </div>
  );
}

/**
 * Status buttons. With two, the secondary one shrinks to an icon (unless `labeled`); its name
 * stays available to screen readers.
 */
function ActionRow({ actions }: { actions: StatusAction[] }) {
  const crowded = actions.length > 1;
  return (
    <div className="flex w-full items-center justify-center gap-2">
      {actions.map((a) => {
        const iconOnly = crowded && !a.primary && a.icon !== undefined && !a.labeled;
        const boxed = crowded && !a.primary && a.labeled;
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
                  : boxed
                    ? "h-12 shrink-0 rounded-xl bg-white/10 ps-3 pe-4 text-[17px] font-bold text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.22)]"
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

const LAYER_PX = 3;
const MAX_LAYERS = 7;

/**
 * A pile seen slightly from the front: the edges of the cards underneath show as thin cream
 * lines below the top card, more of them the more cards there are. The stock thins out as
 * it's drawn and the discard pile thickens as it grows.
 */
function CardStack({
  count,
  cardsPerLayer,
  children,
}: {
  count: number;
  cardsPerLayer: number;
  children: ReactNode;
}) {
  const layers = count <= 1 ? 0 : Math.min(MAX_LAYERS, Math.ceil((count - 1) / cardsPerLayer));
  const edges: string[] = [];
  for (let i = 1; i <= layers; i++) {
    // A dark hairline, then the cream edge of the next card down.
    edges.push(`0 ${i * LAYER_PX - 2}px 0 0 rgb(0 0 0 / 0.35)`, `0 ${i * LAYER_PX}px 0 0 #ece5d3`);
  }
  edges.push(`0 ${layers * LAYER_PX + 4}px 8px rgb(0 0 0 / 0.45)`);
  return (
    // Bottom padding keeps the edges inside the box, so rings drawn around the pile include them.
    <span className="block" style={{ paddingBottom: layers * LAYER_PX }}>
      <span
        className="block rounded-[8px] transition-[box-shadow] duration-300"
        style={{ boxShadow: edges.join(", ") }}
      >
        {children}
      </span>
    </span>
  );
}

/** A flag on a pole: "this is the end of the round". */
function EndRoundIcon() {
  return (
    <svg
      aria-hidden="true"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 21V4" />
      <path d="M5 4h11l-2 4 2 4H5" fill="currentColor" fillOpacity="0.25" />
    </svg>
  );
}
