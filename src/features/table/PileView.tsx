import { type Card, locksDiscardPile } from "../../../engine/cards";
import { t } from "../../i18n/pt-BR";
import { PlayingCard } from "../../ui/PlayingCard";

type PileViewProps = {
  stockCount: number;
  discardPile: Card[];
};

export function PileView({ stockCount, discardPile }: PileViewProps) {
  const top = discardPile.at(-1) ?? null;
  const locked = top !== null && locksDiscardPile(top);

  return (
    <div className="flex items-end justify-center gap-5">
      <div className="flex flex-col items-center gap-1">
        <div className="relative">
          <PlayingCard card={null} size="pile" />
          <span
            role="img"
            aria-label={t.table.stockCount(stockCount)}
            className="absolute -right-2 -bottom-2 grid min-w-8 place-items-center rounded-full border-2 border-felt-950 bg-white px-1.5 text-[16px] font-extrabold text-ink-black tabular-nums"
          >
            {stockCount}
          </span>
        </div>
        <span className="text-[14px] font-semibold uppercase tracking-wide text-white/80">
          {t.table.stock}
        </span>
      </div>

      <div className="flex flex-col items-center gap-1">
        <div className="relative">
          {top === null ? (
            <div className="h-[86px] w-[62px] rounded-[8px] border-2 border-dashed border-white/40" />
          ) : (
            <>
              {discardPile.length > 1 && (
                <div aria-hidden="true" className="absolute top-0 left-0 -translate-x-[6px] rotate-[-7deg]">
                  <PlayingCard card={discardPile.at(-2) ?? null} size="pile" />
                </div>
              )}
              <PlayingCard card={top} size="pile" />
            </>
          )}
          {locked && (
            <span className="absolute -right-3 -bottom-2 flex items-center gap-1 rounded-full bg-ink-black px-2 py-0.5 text-[14px] font-bold text-white">
              <LockIcon />
              {t.table.discardPileLocked}
            </span>
          )}
        </div>
        <span className="text-[14px] font-semibold uppercase tracking-wide text-white/80">
          {t.table.discardPile} · {discardPile.length}
        </span>
      </div>
    </div>
  );
}

function LockIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" />
    </svg>
  );
}
