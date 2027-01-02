import { useMutation } from "convex/react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { t } from "../../i18n/pt-BR";
import { errorMessage } from "../../lib/errors";
import { getToken } from "../../lib/session";
import { Dialog } from "../../ui/Dialog";
import type { SeatMeta } from "../table/types";
import type { useVoice } from "../voice/useVoice";
import { JoinRoomByLink } from "./JoinRoomByLink";

const paths = {
  zoom: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5M7.5 10.5h6m-3-3v6",
  audio: "M3 10v4m4.5-8v12M12 3v18m4.5-14v10M21 10v4",
  hear: "M3 9h4l5-4v14l-5-4H3zM16 9a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12",
  hangup:
    "M2 14c0-7 20-7 20 0v1a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-2a12 12 0 0 0-8 0v2a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z",
  link: "M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2",
  reload: "M3 4v6h6M3.5 10a8.5 8.5 0 1 1 .8 6",
  exit: "M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5m-1-8h12m-5-5 5 5-5 5",
  copy: "M11 8h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2ZM15 5V4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h1",
  check: "m4 12 5 5L20 6",
  arrow: "m9 5 7 7-7 7",
};

function Icon({ name, className }: { name: keyof typeof paths; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d={paths[name]} />
    </svg>
  );
}

function MenuRow({
  icon,
  label,
  hint,
  checked,
  expanded,
  onClick,
}: {
  icon: keyof typeof paths;
  label: string;
  hint?: string;
  checked?: boolean;
  expanded?: boolean;
  onClick: () => void;
}) {
  const danger = icon === "exit";
  return (
    <button
      type="button"
      onClick={onClick}
      {...(checked !== undefined && { role: "switch", "aria-checked": checked })}
      aria-expanded={expanded}
      className={`flex w-full items-center gap-3 rounded-xl px-1.5 text-left text-[17px] font-semibold max-[355px]:gap-1.5 max-[355px]:px-0 max-[355px]:text-[16px] transition-colors hover:bg-white/5 active:bg-white/10 ${hint ? "min-h-[66px] py-2" : "min-h-[51px] py-1"} ${danger ? "text-[#ffb4a8]" : "text-white"}`}
    >
      <Icon name={icon} className={danger ? "shrink-0" : "shrink-0 text-emerald-100/75"} />
      <span className="min-w-0 flex-1 leading-tight wrap-anywhere">
        {label}
        {hint && <span className="mt-0.5 block text-[14px] font-normal text-white/65">{hint}</span>}
      </span>
      {checked !== undefined && (
        <span
          aria-hidden="true"
          className={`relative h-[28px] w-[48px] shrink-0 rounded-full transition-colors ${checked ? "bg-turn" : "bg-white/25"}`}
        >
          <span
            className={`absolute top-[3px] left-[3px] size-[22px] rounded-full bg-white shadow-sm transition-transform ${checked ? "translate-x-[20px]" : ""}`}
          />
        </span>
      )}
      {expanded !== undefined && (
        <Icon
          name="arrow"
          className={`size-4 text-white/60 transition-transform ${expanded ? "rotate-90" : ""}`}
        />
      )}
    </button>
  );
}

function TableInvite({ code, round }: { code: string; round: number }) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/sala/${code}`);
      setResult("copied");
      setTimeout(() => setResult(null), 2500);
    } catch {
      setResult("failed");
    }
  };
  return (
    <>
      <div className="my-3 flex items-center justify-between gap-2 rounded-2xl bg-felt-950/65 px-3 py-3">
        <div className="flex items-center gap-2">
          <svg
            aria-hidden="true"
            viewBox="0 0 52 52"
            className="size-11 max-[400px]:size-9 max-[381px]:hidden"
          >
            <g transform="rotate(-14 20 28)">
              <rect x="5" y="7" width="28" height="39" rx="4" fill="#fff9e8" />
              <path fill="#cc3b40" d="m12 22-4-5q-1-5 4-3 5-2 4 3Z" />
            </g>
            <g transform="rotate(12 33 27)">
              <rect
                x="18"
                y="5"
                width="29"
                height="41"
                rx="4"
                fill="#fffdf7"
                stroke="#123b2d"
                strokeWidth="1.6"
              />
              <path
                fill="#162c23"
                d="M33 16c-2 4-8 6-8 11 0 4 5 5 7 2l-2 6h6l-2-6c2 3 7 2 7-2 0-5-6-7-8-11"
              />
            </g>
          </svg>
          <p className="flex flex-col leading-tight">
            <span className="text-[14px] font-medium text-white/70">{t.table.round(round)}</span>
            <span className="sr-only">{t.room.codeIs}</span>
            <span className="font-mono text-[24px] font-extrabold tracking-[0.12em]">{code}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={copy}
          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-turn/10 px-2 text-[15px] font-bold whitespace-nowrap text-turn transition-colors hover:bg-turn/20 active:bg-turn/25"
        >
          <Icon name={result === "copied" ? "check" : "copy"} className="size-4 max-[357px]:hidden" />
          <span aria-live="polite">{result === "copied" ? t.room.copied : t.room.copyLinkShort}</span>
        </button>
      </div>
      {result === "failed" && (
        <p role="alert" className="text-[15px] text-red-200">
          {t.menu.copyFailed}
        </p>
      )}
    </>
  );
}

type MenuProps = {
  open: boolean;
  onClose: () => void;
  gameId: Id<"games">;
  code: string;
  round: number;
  isHost: boolean;
  voiceEnabled: boolean;
  voice: ReturnType<typeof useVoice>;
  seats: SeatMeta[];
  autoZoom: boolean;
  onZoom: (on: boolean) => void;
};

export function TableMenu({
  open,
  onClose,
  gameId,
  code,
  round,
  isHost,
  voiceEnabled,
  voice,
  seats,
  autoZoom,
  onZoom,
}: MenuProps) {
  const navigate = useNavigate();
  const setVoiceEnabled = useMutation(api.rooms.setVoiceEnabled);
  const [voiceError, setVoiceError] = useState("");
  const [joining, setJoining] = useState(false);
  const hasVoice = voice.state !== "off";
  const close = () => {
    setJoining(false);
    setVoiceError("");
    onClose();
  };
  return (
    <Dialog open={open} onClose={close} labelledBy="menu-title" closeLabel={t.table.closeMenu}>
      <h2 id="menu-title" className="pl-1 text-[24px] leading-[36px] font-bold tracking-tight">
        {t.menu.title}
      </h2>
      <TableInvite code={code} round={round} />
      <MenuRow
        icon="zoom"
        label={t.menu.autoZoom}
        hint={t.menu.autoZoomHint}
        checked={autoZoom}
        onClick={() => onZoom(!autoZoom)}
      />
      {(isHost || hasVoice || !voiceEnabled) && (
        <section className="my-1.5 border-y border-white/12 py-1.5" aria-label={t.menu.voice}>
          {isHost ? (
            <MenuRow
              icon="audio"
              label={t.menu.voice}
              hint={voiceEnabled ? t.menu.voiceOn : t.menu.voiceOff}
              checked={voiceEnabled}
              onClick={() => {
                setVoiceError("");
                void setVoiceEnabled({ token: getToken(), code, gameId, enabled: !voiceEnabled }).catch(
                  (error) => setVoiceError(errorMessage(error)),
                );
              }}
            />
          ) : (
            !voiceEnabled && <p className="p-2 text-[16px] text-white/75">{t.voice.disabled}</p>
          )}
          {voiceError && (
            <p role="alert" className="text-red-200">
              {voiceError}
            </p>
          )}
          {voice.participants.map((other) => (
            <MenuRow
              key={other}
              icon="hear"
              label={t.voice.listen(seats[other]?.name ?? "")}
              checked={!voice.silenced.includes(other)}
              onClick={() => voice.listen(other, voice.silenced.includes(other))}
            />
          ))}
          {hasVoice && <MenuRow icon="hangup" label={t.voice.leave} onClick={voice.leave} />}
        </section>
      )}
      <MenuRow icon="link" label={t.menu.another} expanded={joining} onClick={() => setJoining(!joining)} />
      {joining && <JoinRoomByLink onDone={close} />}
      <MenuRow icon="reload" label={t.menu.reload} onClick={() => window.location.reload()} />
      <div className="mt-1.5 -mb-2 border-t border-white/12 pt-1.5">
        <MenuRow icon="exit" label={t.table.leaveGame} onClick={() => navigate("/")} />
      </div>
    </Dialog>
  );
}
