import type { ActionButton } from "./useTurnController";

type ActionBarProps = {
  hint: string;
  error: string | null;
  buttons: ActionButton[];
  extraButton: ActionButton | null;
};

const base =
  "min-h-[52px] flex-1 whitespace-nowrap rounded-xl px-1.5 text-[18px] font-bold disabled:cursor-not-allowed disabled:border disabled:border-white/20 disabled:bg-transparent disabled:text-white/45";
const styles = {
  primary: `${base} bg-turn text-ink-black`,
  secondary: `${base} border border-white/25 bg-white/12 text-white`,
};

export function ActionBar({ hint, error, buttons, extraButton }: ActionBarProps) {
  return (
    <div className="flex flex-col gap-2 px-3 pt-2 pb-[max(12px,env(safe-area-inset-bottom))]">
      {error ? (
        <p
          role="alert"
          className="rounded-lg bg-them-strong px-3 py-1.5 text-center text-[17px] font-semibold"
        >
          {error}
        </p>
      ) : (
        <p role="status" className="min-h-[24px] text-center text-[17px] font-medium text-white/90">
          {hint}
        </p>
      )}
      {extraButton && (
        <button
          type="button"
          onClick={extraButton.onPress}
          className="min-h-[44px] self-center rounded-xl border border-white/30 px-4 text-[17px] font-semibold underline-offset-4"
        >
          {extraButton.label}
        </button>
      )}
      {buttons.length > 0 && (
        <div className="flex gap-2">
          {buttons.map((b, i) => (
            <button
              key={b.label}
              type="button"
              onClick={b.onPress}
              disabled={b.disabled}
              className={`${styles[b.kind]} ${i === 0 && buttons.length === 3 ? "flex-[0.85]" : ""}`}
            >
              {b.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
