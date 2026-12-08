import { useId } from "react";

const CREAM = "#f6ead2";
const RED = "#a4142d";
const DEEP = "#6e0a1d";

/** Eight petals around the centre: the rosette in the medallion. */
const PETALS = [0, 45, 90, 135, 180, 225, 270, 315];
/** Inner corners of the frame, for the corner ornaments. */
const CORNERS: Array<[number, number, number]> = [
  [8.2, 8.2, 0],
  [41.8, 8.2, 90],
  [41.8, 61.8, 180],
  [8.2, 61.8, 270],
];

/**
 * The back of a card, drawn like a printed casino deck: a cream margin around a deep red field
 * with a fine engraved lattice, a double cream frame with corner ornaments, and a rosette
 * medallion. Symmetric top to bottom, so it looks the same either way up.
 */
export function CardBack() {
  const id = useId().replace(/:/g, "");
  return (
    <svg aria-hidden="true" viewBox="0 0 50 70" className="block size-full" preserveAspectRatio="none">
      <defs>
        <linearGradient id={`field-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b51a35" />
          <stop offset="0.5" stopColor={RED} />
          <stop offset="1" stopColor="#8e0f26" />
        </linearGradient>
        {/* Engraved look: two crossing sets of hairlines with a dot where they meet. */}
        <pattern
          id={`lattice-${id}`}
          width="3.2"
          height="3.2"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <path d="M0 0H3.2M0 0V3.2" stroke={CREAM} strokeOpacity="0.32" strokeWidth="0.35" />
          <circle cx="1.6" cy="1.6" r="0.32" fill={CREAM} fillOpacity="0.38" />
        </pattern>
        <radialGradient id={`vignette-${id}`} cx="50%" cy="50%" r="70%">
          <stop offset="0.55" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.28" />
        </radialGradient>
        <radialGradient id={`medal-${id}`} cx="50%" cy="45%" r="60%">
          <stop offset="0" stopColor="#c11d3a" />
          <stop offset="1" stopColor={DEEP} />
        </radialGradient>
        <linearGradient id={`gloss-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.16" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Red field inside the cream margin, with the lattice and a soft darkening at the edges. */}
      <rect x="2.6" y="2.6" width="44.8" height="64.8" rx="2.6" fill={`url(#field-${id})`} />
      <rect x="2.6" y="2.6" width="44.8" height="64.8" rx="2.6" fill={`url(#lattice-${id})`} />
      <rect x="2.6" y="2.6" width="44.8" height="64.8" rx="2.6" fill={`url(#vignette-${id})`} />

      {/* Double cream frame. */}
      <rect x="5" y="5" width="40" height="60" rx="1.8" fill="none" stroke={CREAM} strokeWidth="0.75" />
      <rect
        x="6.4"
        y="6.4"
        width="37.2"
        height="57.2"
        rx="1.2"
        fill="none"
        stroke={CREAM}
        strokeOpacity="0.6"
        strokeWidth="0.35"
      />

      {/* Corner ornaments: a quarter rosette tucked into each inner corner. */}
      {CORNERS.map(([x, y, angle]) => (
        <g key={angle} transform={`translate(${x} ${y}) rotate(${angle})`}>
          <path d="M0 0m0 3.6A3.6 3.6 0 0 1 3.6 0" fill="none" stroke={CREAM} strokeWidth="0.45" />
          <path
            d="M0 0m0 2.2A2.2 2.2 0 0 1 2.2 0"
            fill="none"
            stroke={CREAM}
            strokeOpacity="0.7"
            strokeWidth="0.35"
          />
          <circle cx="0.6" cy="0.6" r="0.7" fill={CREAM} />
        </g>
      ))}

      {/* Diamonds linking the medallion to the frame, top and bottom. */}
      <path
        d="M25 8.6l1.4 2.4-1.4 2.4-1.4-2.4Z M25 61.4l1.4-2.4-1.4-2.4-1.4 2.4Z"
        fill={CREAM}
        fillOpacity="0.85"
      />
      <path d="M25 13.6V22.6M25 47.4V56.4" stroke={CREAM} strokeOpacity="0.55" strokeWidth="0.35" />

      {/* Medallion: dotted outer ring, solid ring, eight-petal rosette, red heart. */}
      <circle
        cx="25"
        cy="35"
        r="12"
        fill="none"
        stroke={CREAM}
        strokeOpacity="0.6"
        strokeWidth="0.5"
        strokeDasharray="0.1 1.1"
        strokeLinecap="round"
      />
      <circle cx="25" cy="35" r="10.2" fill={`url(#medal-${id})`} stroke={CREAM} strokeWidth="0.8" />
      <circle cx="25" cy="35" r="8.9" fill="none" stroke={CREAM} strokeOpacity="0.45" strokeWidth="0.3" />
      {PETALS.map((angle) => (
        <ellipse
          key={angle}
          cx="25"
          cy="30.1"
          rx="1.55"
          ry="3.6"
          transform={`rotate(${angle} 25 35)`}
          fill={CREAM}
          fillOpacity={angle % 90 === 0 ? 0.95 : 0.6}
        />
      ))}
      <circle cx="25" cy="35" r="2.3" fill={DEEP} stroke={CREAM} strokeWidth="0.6" />
      <circle cx="25" cy="35" r="0.8" fill={CREAM} />

      {/* A light sheen across the top left, like a lacquered card. */}
      <rect x="2.6" y="2.6" width="44.8" height="64.8" rx="2.6" fill={`url(#gloss-${id})`} />
    </svg>
  );
}
