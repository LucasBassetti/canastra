import { type MouseEvent, type ReactNode, useEffect, useRef } from "react";

type DialogProps = {
  open: boolean;
  /** When set, Escape and a tap outside the dialog close it. */
  onClose?: () => void;
  labelledBy: string;
  /** Label of an ✕ button in the top-right corner that closes the dialog (needs `onClose`). */
  closeLabel?: string;
  /** Slides up from the bottom edge instead of sitting in the middle: for a quick choice. */
  sheet?: boolean;
  compact?: boolean;
  children: ReactNode;
};

/** Native <dialog>: focus trap, Escape and inert background come from the platform. */
export function Dialog({
  open,
  onClose,
  labelledBy,
  closeLabel,
  sheet = false,
  compact = false,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // A tap on the dimmed backdrop lands on the <dialog> element itself, outside its box.
  const closeOnBackdrop = (e: MouseEvent<HTMLDialogElement>) => {
    if (!onClose || e.target !== e.currentTarget) return;
    const box = e.currentTarget.getBoundingClientRect();
    const inside =
      e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
    if (!inside) onClose();
  };

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes it (onCancel); the click is only the backdrop.
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      onClick={closeOnBackdrop}
      className={`overscroll-contain border-0 bg-felt-900 text-white shadow-2xl backdrop:bg-black/60 ${
        sheet
          ? "sheet-enter mx-auto mt-auto mb-0 w-full max-w-[520px] rounded-t-[28px] px-5 pt-5 pb-[max(28px,env(safe-area-inset-bottom))]"
          : compact
            ? "m-auto w-[min(86vw,340px)] rounded-3xl p-5"
            : "m-auto w-[min(92vw,440px)] rounded-3xl p-5"
      }`}
    >
      {closeLabel && onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          title={closeLabel}
          className={`absolute ${sheet ? "top-4 right-5" : "top-3 right-3"} grid size-11 place-items-center rounded-full bg-white/10 text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)] transition-[scale] duration-150 active:scale-[0.96]`}
        >
          <svg
            aria-hidden="true"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      )}
      {children}
    </dialog>
  );
}
