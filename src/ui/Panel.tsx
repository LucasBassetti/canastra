import type { ReactNode } from "react";

/** Raised surface on the felt: soft depth from shadows, a hairline for the edge. */
export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-3xl bg-felt-950/45 p-5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.07),0_8px_24px_rgb(0_0_0/0.25)] ${className}`}
    >
      {children}
    </div>
  );
}
