import { useLayoutEffect, useRef, useState } from "react";

const HIGHLIGHT_MS = 1600;

/**
 * Ids that just appeared in `ids`, kept for the length of the highlight animation.
 * With `animateFirst`, everything counts as new on mount (a meld laid after the table opened);
 * otherwise the first render is the baseline.
 */
export function useNewIds(ids: readonly string[], animateFirst: boolean): ReadonlySet<string> {
  const previous = useRef<Set<string> | null>(animateFirst ? new Set() : null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const key = ids.join(",");

  // Layout effect so the animation class lands before the first paint (no flash of the card).
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` captures the ids
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = new Set(ids);
    if (!before) return;
    const added = ids.filter((id) => !before.has(id));
    if (added.length === 0) return;
    setFresh(new Set(added));
    const timer = setTimeout(() => setFresh(new Set()), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [key]);

  return fresh;
}
