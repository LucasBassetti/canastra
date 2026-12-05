import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Card, CardId } from "../../../engine/cards";
import type { GameEvent } from "../../../engine/types";
import { EASE_OUT, prefersReducedMotion } from "../../lib/motion";
import { PlayingCard } from "../../ui/PlayingCard";
import { lastRectOf } from "./useFlip";

const DURATION = 460;
const STAGGER = 90;
/** A card leaving or reaching a player chip is drawn small, as if tucked into their hand. */
const CHIP_SCALE = 0.45;

type Flight = {
  id: number;
  card: Card | null;
  from: DOMRect;
  to: DOMRect;
  fromChip: boolean;
  toChip: boolean;
  delay: number;
  /** The real card at the destination, hidden until the flying copy lands. */
  target: Element | null;
};

type FlightLayerProps = {
  log: GameEvent[];
  mySeat: number;
  /** The card I just drew (only known on my turn). */
  drawnCardId: CardId | null;
  hand: Card[];
};

const rectOf = (selector: string) => document.querySelector(selector)?.getBoundingClientRect() ?? null;
const pileTopCard = () => document.querySelector('[data-fly="pile"] > :last-child');

/**
 * Cards fly between the stock, the pile, the hand and the other players as events arrive,
 * so every draw, discard and pile take can be followed by eye. Purely visual: the real cards
 * are already in place underneath, hidden until their copy lands.
 */
export function FlightLayer({ log, mySeat, drawnCardId, hand }: FlightLayerProps) {
  const [flights, setFlights] = useState<Flight[]>([]);
  const seen = useRef<number | null>(null);
  const nextId = useRef(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reacts to new log entries only
  useEffect(() => {
    const last = log.at(-1)?.seq ?? 0;
    // First render, or a new round restarted the log: don't replay history.
    if (seen.current === null || last < seen.current) {
      seen.current = last;
      return;
    }
    const fresh = log.filter((e) => e.seq > (seen.current as number));
    seen.current = last;
    if (fresh.length === 0 || prefersReducedMotion()) return;

    const added: Flight[] = [];
    let delay = 0;
    const push = (f: Omit<Flight, "id" | "delay">) => {
      added.push({ ...f, id: nextId.current++, delay });
      delay += STAGGER;
    };
    const chip = (seat: number) => rectOf(`[data-seat="${seat}"]`);

    for (const event of fresh) {
      const mine = event.seat === mySeat;
      if (event.type === "drewFromStock") {
        const from = rectOf('[data-fly="stock"]');
        if (mine) {
          const target = drawnCardId ? document.querySelector(`[data-flip-id="${drawnCardId}"]`) : null;
          const to = target?.getBoundingClientRect() ?? null;
          const card = hand.find((c) => c.id === drawnCardId) ?? null;
          if (from && to) push({ card, from, to, fromChip: false, toChip: false, target });
        } else {
          const to = chip(event.seat);
          if (from && to) push({ card: null, from, to, fromChip: false, toChip: true, target: null });
        }
      } else if (event.type === "discarded" || event.type === "redrew") {
        const card = event.type === "discarded" ? event.card : event.discarded;
        const from = mine ? lastRectOf(card.id) : chip(event.seat);
        const to = rectOf('[data-fly="pile"]');
        if (from && to) push({ card, from, to, fromChip: !mine, toChip: false, target: pileTopCard() });
      } else if (event.type === "tookDiscardPile") {
        const from = rectOf('[data-fly="pile"]');
        const to = mine ? rectOf('[data-fly="hand"]') : chip(event.seat);
        if (!from || !to) continue;
        // A few cards are enough to read as "the whole pile went there".
        for (const card of event.cards.slice(-3).reverse()) {
          push({ card, from, to, fromChip: false, toChip: !mine, target: null });
        }
      }
    }
    if (added.length > 0) setFlights((f) => [...f, ...added]);
  }, [log]);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-40">
      {flights.map((f) => (
        <FlyingCard
          key={f.id}
          flight={f}
          onDone={() => setFlights((all) => all.filter((x) => x.id !== f.id))}
        />
      ))}
    </div>
  );
}

function FlyingCard({ flight, onDone }: { flight: Flight; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: one animation per mounted flight
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const { from, to } = flight;
    const center = (r: DOMRect) => ({ x: r.left + r.width / 2 - w / 2, y: r.top + r.height / 2 - h / 2 });
    const a = center(from);
    const b = center(to);
    const s0 = flight.fromChip ? CHIP_SCALE : Math.min(1.3, from.width / w);
    // Landing in the hand section (a pile take) keeps the card's own size.
    const s1 = flight.toChip ? CHIP_SCALE : to.width > w * 2 ? 1 : to.width / w;
    // A small arc and tilt: cards are tossed, not slid.
    const mid = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 28 };
    const tilt = b.x >= a.x ? 8 : -8;

    const total = DURATION + flight.delay;
    flight.target?.animate([{ opacity: 0 }, { opacity: 0 }], { duration: total });
    const animation = el.animate(
      [
        {
          transform: `translate(${a.x}px, ${a.y}px) scale(${s0}) rotate(0deg)`,
          opacity: flight.fromChip ? 0 : 1,
        },
        {
          transform: `translate(${mid.x}px, ${mid.y}px) scale(${((s0 + s1) / 2) * 1.06}) rotate(${tilt}deg)`,
          opacity: 1,
          offset: 0.5,
        },
        {
          transform: `translate(${b.x}px, ${b.y}px) scale(${s1}) rotate(0deg)`,
          opacity: flight.toChip ? 0 : 1,
        },
      ],
      { duration: DURATION, delay: flight.delay, easing: EASE_OUT, fill: "both" },
    );
    // A cancelled animation (unmount, or React's dev double-mount) must not drop the flight.
    animation.finished.then(onDone, () => {});
    return () => animation.cancel();
  }, []);

  return (
    <div ref={ref} className="absolute top-0 left-0 origin-center will-change-transform">
      <PlayingCard card={flight.card} size="hand" />
    </div>
  );
}
