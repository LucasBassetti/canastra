import { t } from "../../i18n/pt-BR";

export type MicState = "off" | "joining" | "live" | "muted";

export function Microphone({
  state,
  onClick,
  disabledLabel = t.voice.solo,
}: {
  state: MicState;
  onClick?: () => void;
  disabledLabel?: string;
}) {
  const label = !onClick
    ? disabledLabel
    : { off: t.voice.join, joining: t.voice.joining, live: t.voice.mute, muted: t.voice.unmute }[state];
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={!onClick || state === "joining"}
      onClick={onClick}
      className={`grid size-10 shrink-0 place-items-center rounded-full transition-[scale,background-color] active:scale-95 ${!onClick ? "opacity-40 cursor-default" : ""} ${state === "live" ? "bg-green-400 text-felt-950" : state === "muted" ? "bg-white/15 text-turn ring-1 ring-turn" : "bg-felt-950/60 text-white/90 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]"}`}
    >
      {state === "joining" ? (
        <span className="size-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
      ) : (
        <svg
          aria-hidden="true"
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {state === "live" ? (
            <>
              <rect x="9" y="2" width="6" height="13" rx="3" />
              <path d="M5 10v2a7 7 0 0 0 14 0v-2" />
            </>
          ) : (
            <path d="M3 3l18 18M9 9v3a3 3 0 0 0 5 2M15 10V5a3 3 0 0 0-5.9-.8M5 10v2a7 7 0 0 0 12 5M19 10v2l-.1 1.3" />
          )}
          <path d="M12 19v3M9 22h6" />
        </svg>
      )}
    </button>
  );
}
