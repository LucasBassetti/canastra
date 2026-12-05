import { t } from "../../i18n/pt-BR";
import { PlayingCard } from "../../ui/PlayingCard";
import type { MeldViewModel } from "./types";

const CANASTA_LENGTH = 7;

type MeldViewProps = {
  meld: MeldViewModel;
  /** When set, the meld is a button (e.g. to add selected cards to it). */
  onPress?: () => void;
};

export function MeldView({ meld, onPress }: MeldViewProps) {
  const isCanasta = meld.cards.length >= CANASTA_LENGTH;
  const kindLabel = meld.isDirty ? t.table.dirty : t.table.clean;
  const suit = meld.cards.find((c) => c.suit !== null)?.suit ?? null;
  const label = t.meldLabel(suit, meld.cards.length, isCanasta, meld.isDirty);

  const content = (
    <>
      <div className="flex">
        {meld.cards.map((card, i) => (
          <PlayingCard
            key={card.id}
            card={card}
            size="meld"
            className={i === 0 ? "" : "-ml-[calc(var(--meld-card-w)*0.53)]"}
          />
        ))}
      </div>
      {isCanasta && (
        <span
          className={`absolute inset-x-0 bottom-0 rounded-b-[6px] py-[1px] text-center text-[14px] font-extrabold uppercase tracking-wide text-ink-black ${
            meld.isDirty ? "bg-ribbon-dirty" : "bg-ribbon-clean"
          }`}
        >
          {kindLabel}
        </span>
      )}
    </>
  );

  if (onPress) {
    return (
      <button
        type="button"
        onClick={onPress}
        aria-label={label}
        className={`relative rounded-[6px] ${meld.isStaged ? "outline-[3px] outline-offset-2 outline-turn outline-dashed" : ""}`}
      >
        {content}
      </button>
    );
  }
  return (
    <div role="img" aria-label={label} className="relative">
      {content}
    </div>
  );
}
