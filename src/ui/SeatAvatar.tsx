import { useEffect, useState } from "react";

type Occupant = { kind: "empty" | "bot" | "human"; name: string | null };

/** How long the ring around whoever just took the seat stays (see .seat-arrived in index.css). */
const ARRIVED_MS = 1800;

const sameOccupant = (a: Occupant, b: Occupant) =>
  a.kind === b.kind && (a.kind !== "human" || a.name === b.name);

/**
 * Who plays here: a person's initial, a robot, or "+" for a free seat. When a person takes the
 * seat, or a robot takes over for one and hands it back, the avatar turns over like a coin and a
 * ring marks it for a moment. Nothing plays on first render, when a bot fills a free seat or
 * when a seat empties.
 */
export function SeatAvatar({
  kind,
  name,
  iconSize,
  className,
}: Occupant & { iconSize: number; className: string }) {
  const [current, setCurrent] = useState<Occupant>({ kind, name });
  const [left, setLeft] = useState<Occupant | null>(null);
  if (!sameOccupant(current, { kind, name })) {
    setCurrent({ kind, name });
    setLeft(kind === "human" || (kind === "bot" && current.kind === "human") ? current : null);
  }
  useEffect(() => {
    if (!left) return;
    const timer = setTimeout(() => setLeft(null), ARRIVED_MS);
    return () => clearTimeout(timer);
  }, [left]);

  return (
    <span
      aria-hidden="true"
      data-arrived={left ? "" : undefined}
      className={`relative grid shrink-0 place-items-center rounded-full font-extrabold ${left ? "seat-arrived" : ""} ${className}`}
    >
      {left && (
        <span className="seat-face-out absolute inset-0 grid place-items-center">
          <Face {...left} iconSize={iconSize} />
        </span>
      )}
      <span className={left ? "seat-face-in" : ""}>
        <Face kind={kind} name={name} iconSize={iconSize} />
      </span>
    </span>
  );
}

function Face({ kind, name, iconSize }: Occupant & { iconSize: number }) {
  if (kind === "empty") return "+";
  if (kind === "human") return (name ?? "?").slice(0, 1).toUpperCase();
  return (
    <svg aria-hidden="true" width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2a1.5 1.5 0 0 1 .75 2.8V6H17a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3h4.25V4.8A1.5 1.5 0 0 1 12 2ZM9 11a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm6 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm-6 5v1h6v-1H9ZM1 11h2v4H1v-4Zm20 0h2v4h-2v-4Z" />
    </svg>
  );
}
