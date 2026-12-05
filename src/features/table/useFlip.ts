import { type RefObject, useLayoutEffect, useRef } from "react";
import { EASE_OUT, prefersReducedMotion } from "../../lib/motion";

/** Last on-screen box of every [data-flip-id] element, kept after it leaves (for flights). */
const lastRects = new Map<string, DOMRect>();
export const lastRectOf = (id: string) => lastRects.get(id) ?? null;

/**
 * FLIP: when the order of [data-flip-id] children changes (organize, a card laid down, a card
 * drawn), each one that moved slides from its old spot to the new one instead of jumping.
 */
export function useFlip(container: RefObject<HTMLElement | null>, orderKey: string, paused: boolean) {
  const previous = useRef(new Map<string, DOMRect>());

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the order changes; refs are stable
  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const nodes = [...root.querySelectorAll<HTMLElement>("[data-flip-id]")];
    const next = new Map<string, DOMRect>();
    for (const node of nodes) next.set(node.dataset.flipId as string, node.getBoundingClientRect());

    if (!paused && !prefersReducedMotion()) {
      for (const node of nodes) {
        const id = node.dataset.flipId as string;
        const before = previous.current.get(id);
        const after = next.get(id);
        if (!before || !after) continue;
        const dx = before.left - after.left;
        const dy = before.top - after.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
        node.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }], {
          duration: 280,
          easing: EASE_OUT,
        });
      }
    }
    previous.current = next;
    for (const [id, rect] of next) lastRects.set(id, rect);
  }, [orderKey]);
}
