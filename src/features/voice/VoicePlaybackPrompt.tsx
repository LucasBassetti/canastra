import { useEffect, useState } from "react";
import { t } from "../../i18n/pt-BR";
import { Dialog } from "../../ui/Dialog";

// Mounted only after play() reports NotAllowedError. Give a normal tap on the
// table a chance to start playback before interrupting the game with a dialog.
export function VoicePlaybackPrompt({
  unlock,
  leave,
  live,
}: {
  unlock: () => void;
  leave: () => void;
  live: boolean;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) return;
    const timer = window.setTimeout(() => setOpen(true), 1800);
    window.addEventListener("click", unlock, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("click", unlock, true);
    };
  }, [open, unlock]);

  return (
    <Dialog open={open} onClose={leave} labelledBy="voice-title" compact>
      <div className="flex flex-col items-center pt-1 text-center">
        <div className="grid size-14 place-items-center rounded-full bg-turn/10 text-turn">
          <svg
            aria-hidden="true"
            width="32"
            height="32"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 9h4l5-4v14l-5-4H3zM16 9a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12" />
          </svg>
        </div>
        <h2 id="voice-title" className="mt-3 text-[23px] font-bold tracking-tight">
          {t.voice.promptTitle}
        </h2>
        <p className="mt-1 text-[17px] leading-snug text-balance text-white/75">
          {live ? t.voice.blocked : t.voice.listenOnly}
        </p>
        <button
          type="button"
          onClick={unlock}
          className="mt-5 min-h-[52px] w-full rounded-2xl bg-turn text-[18px] font-bold text-ink-black transition hover:brightness-105 active:scale-[0.98]"
        >
          {t.voice.unlock}
        </button>
        <button
          type="button"
          onClick={leave}
          className="-mb-2 mt-1 min-h-[48px] w-full rounded-xl text-[16px] font-semibold text-white/75 transition-colors hover:bg-white/5 active:bg-white/10"
        >
          {live ? t.voice.leave : t.voice.later}
        </button>
      </div>
    </Dialog>
  );
}
