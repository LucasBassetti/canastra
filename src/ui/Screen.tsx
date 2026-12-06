import type { ReactNode } from "react";

/** Full-height felt page with comfortable padding for non-table screens. */
export function Screen({ children, dense = false }: { children: ReactNode; dense?: boolean }) {
  return (
    <main
      className={`mx-auto flex min-h-dvh max-w-[520px] flex-col ${dense ? "gap-4" : "gap-6"} overflow-x-clip px-5 pt-[max(24px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]`}
      style={{
        background:
          "radial-gradient(ellipse at 50% 30%, var(--color-felt-700) 0%, var(--color-felt-800) 50%, var(--color-felt-900) 100%)",
      }}
    >
      {children}
    </main>
  );
}
