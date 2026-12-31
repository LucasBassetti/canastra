import { Component, type RefObject } from "react";
import { EASE_OUT, prefersReducedMotion } from "../../lib/motion";

const DURATION = 320;

type GlideProps = {
  root: RefObject<HTMLElement | null>;
  /** The table rearranges when this changes. */
  layoutKey: string;
};

const parts = (root: HTMLElement | null) => [...(root?.querySelectorAll<HTMLElement>("[data-glide]") ?? [])];

/**
 * When the zoom rearranges the table, panels and melds glide from where they were instead of
 * jumping, so it's easy to follow what grew. The layout is final at once; only the drawing moves.
 * A class component because only getSnapshotBeforeUpdate sees the table right before it changes.
 *
 * `data-glide` names a part and `data-glide-as` says how it moves: "box" (a panel's frame changes
 * height), "scale" (a meld moves and changes size) or "move".
 */
export class Glide extends Component<GlideProps> {
  private running: Animation[] = [];

  override getSnapshotBeforeUpdate(previous: GlideProps): Map<string, DOMRect> | null {
    if (previous.layoutKey === this.props.layoutKey || prefersReducedMotion()) return null;
    return new Map(
      parts(this.props.root.current).map((el) => [el.dataset.glide as string, el.getBoundingClientRect()]),
    );
  }

  override componentDidUpdate(_props: GlideProps, _state: unknown, before: Map<string, DOMRect> | null) {
    // Panels fit their card size in layout effects after this; the next frame has the final spots.
    if (before) requestAnimationFrame(() => this.play(before));
  }

  override render() {
    return null;
  }

  private play(before: Map<string, DOMRect>) {
    for (const a of this.running) a.cancel();
    const root = this.props.root.current;
    const moves = parts(root).flatMap((el) => {
      const from = before.get(el.dataset.glide as string);
      return from ? [{ el, from, to: el.getBoundingClientRect() }] : [];
    });
    const options = { duration: DURATION, easing: EASE_OUT };
    this.running = moves.map(({ el, from, to }) => {
      if (el.dataset.glideAs === "box") {
        const top = Number.parseFloat(getComputedStyle(el).top);
        return el.animate(
          [
            { top: `${top + from.top - to.top}px`, height: `${from.height}px` },
            { top: `${top}px`, height: `${to.height}px` },
          ],
          options,
        );
      }
      const scale = el.dataset.glideAs === "scale" && to.width > 0 ? from.width / to.width : 1;
      return el.animate(
        [
          {
            transformOrigin: "0 0",
            transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${scale})`,
          },
          { transformOrigin: "0 0", transform: "none" },
        ],
        options,
      );
    });
    if (!root || this.running.length === 0) return;
    // Melds may start outside their panel's new box: nothing is clipped until they arrive.
    const mine = this.running;
    root.dataset.gliding = "";
    void Promise.allSettled(mine.map((a) => a.finished)).then(() => {
      if (this.running === mine) delete root.dataset.gliding;
    });
  }
}
