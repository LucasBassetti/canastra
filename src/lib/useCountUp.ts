import { useEffect, useState } from "react";
import { prefersReducedMotion } from "./motion";

/** Counts from `from` to `to` over `duration` ms (ease-out), for scores that just changed. */
export function useCountUp(from: number, to: number, duration = 900, delay = 250): number {
  const [value, setValue] = useState(prefersReducedMotion() ? to : from);

  useEffect(() => {
    if (prefersReducedMotion() || from === to) {
      setValue(to);
      return;
    }
    let frame = 0;
    let start = 0;
    const tick = (now: number) => {
      if (!start) start = now + delay;
      const p = Math.min(1, Math.max(0, (now - start) / duration));
      const eased = 1 - (1 - p) ** 3;
      setValue(Math.round(from + (to - from) * eased));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [from, to, duration, delay]);

  return value;
}
