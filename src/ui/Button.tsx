import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-turn text-ink-black",
  secondary: "border-2 border-white/40 bg-white/10 text-white",
  ghost: "text-white underline underline-offset-4",
};

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  /** Stretches to the container width (default). Set false to size to the label. */
  block?: boolean;
};

export function Button({ variant = "primary", block = true, className = "", ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={`min-h-[56px] rounded-2xl px-5 text-[20px] font-bold transition-[scale] duration-150 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-45 ${
        block ? "w-full" : ""
      } ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}
