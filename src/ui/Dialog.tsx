import { type ReactNode, useEffect, useRef } from "react";

type DialogProps = {
  open: boolean;
  onClose?: () => void;
  labelledBy: string;
  children: ReactNode;
};

/** Native <dialog>: focus trap, Escape and inert background come from the platform. */
export function Dialog({ open, onClose, labelledBy, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      className="m-auto w-[min(92vw,440px)] overscroll-contain rounded-3xl border-0 bg-felt-900 p-5 text-white shadow-2xl backdrop:bg-black/60"
    >
      {children}
    </dialog>
  );
}
