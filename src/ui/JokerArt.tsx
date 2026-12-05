/** Original jester-hat illustration for the joker (coringão). Three-pointed hat with bells. */
export function JokerArt({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" className={className}>
      <g stroke="#16181d" strokeWidth="2.5" strokeLinejoin="round">
        {/* Hat points: red left, blue center, yellow right. */}
        <path d="M22 72 C 12 58, 6 44, 10 30 C 22 42, 34 54, 44 68 Z" fill="#c8102e" />
        <path d="M78 72 C 88 58, 94 44, 90 30 C 78 42, 66 54, 56 68 Z" fill="#f5c542" />
        <path d="M37 70 C 39 46, 45 26, 50 12 C 55 26, 61 46, 63 70 Z" fill="#1d4ed8" />
        {/* Band with alternating diamonds. */}
        <rect x="16" y="66" width="68" height="15" rx="5" fill="#fffdf7" />
        <path d="M24 73.5 l5 -5 l5 5 l-5 5 Z" fill="#c8102e" />
        <path d="M38 73.5 l5 -5 l5 5 l-5 5 Z" fill="#1d4ed8" />
        <path d="M52 73.5 l5 -5 l5 5 l-5 5 Z" fill="#c8102e" />
        <path d="M66 73.5 l5 -5 l5 5 l-5 5 Z" fill="#1d4ed8" />
        {/* Bells at the tips. */}
        <circle cx="10" cy="29" r="6.5" fill="#f5c542" />
        <circle cx="50" cy="11" r="6.5" fill="#f5c542" />
        <circle cx="90" cy="29" r="6.5" fill="#c8102e" />
      </g>
      <g stroke="#16181d" strokeWidth="1.8" strokeLinecap="round">
        <path d="M7 31 h6" />
        <path d="M47 13 h6" />
        <path d="M87 31 h6" />
      </g>
    </svg>
  );
}
