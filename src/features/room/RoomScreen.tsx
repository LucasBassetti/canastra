import { useMutation, useQuery } from "convex/react";
import { type ReactNode, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api } from "../../../convex/_generated/api";
import { t } from "../../i18n/pt-BR";
import { errorMessage } from "../../lib/errors";
import { getSavedName, getToken } from "../../lib/session";
import { Button } from "../../ui/Button";
import { Panel } from "../../ui/Panel";
import { Screen } from "../../ui/Screen";
import { NameForm } from "../home/HomeScreen";

type SeatInfo = { kind: "empty" | "human" | "bot"; name: string | null; isMe: boolean; isHost: boolean };
type RoomInfo = NonNullable<ReturnType<typeof useRoom>>;

const useRoom = (code: string) => useQuery(api.rooms.get, { token: getToken(), code });
const isOpen = (seat: SeatInfo | undefined) => seat !== undefined && seat.kind !== "human";

export function RoomScreen() {
  const { code = "" } = useParams();
  const [hasName, setHasName] = useState(getSavedName() !== "");
  const me = useQuery(api.players.me, { token: getToken() });

  if (!hasName || me === null) {
    return (
      <Screen>
        <header className="flex flex-col items-center gap-3 pt-6 text-center">
          <img src="/icon.svg" alt="" className="size-16 rounded-[18px]" />
          <h1 className="text-[32px] font-extrabold">{t.appName}</h1>
        </header>
        <Panel>
          <NameForm onDone={() => setHasName(true)} />
        </Panel>
      </Screen>
    );
  }
  if (me === undefined) return <Loading />;
  return <RoomBody code={code.toUpperCase()} />;
}

function Loading() {
  return (
    <Screen>
      <p role="status" className="m-auto text-[20px]">
        {t.loading}
      </p>
    </Screen>
  );
}

function Message({ text }: { text: string }) {
  const navigate = useNavigate();
  return (
    <Screen>
      <p role="alert" className="mt-16 text-center text-[22px] font-bold">
        {text}
      </p>
      <Button variant="secondary" onClick={() => navigate("/")}>
        {t.actions.backHome}
      </Button>
    </Screen>
  );
}

function RoomBody({ code }: { code: string }) {
  const navigate = useNavigate();
  const room = useRoom(code);

  useEffect(() => {
    if (room && room.status !== "lobby" && room.gameId && room.mySeat !== -1)
      navigate(`/jogo/${room.gameId}`);
  }, [room, navigate]);

  if (room === undefined) return <Loading />;
  if (room === null) return <Message text={t.errors.byCode.ROOM_NOT_FOUND ?? ""} />;
  if (room.mySeat === -1) {
    // A game in progress still takes people: they sit where a bot is playing.
    if (room.status === "playing" && room.seats.some((s) => s.kind === "bot"))
      return <ChooseSide room={room} />;
    if (room.status !== "lobby") return <Message text={t.errors.byCode.ROOM_IN_PROGRESS ?? ""} />;
    return <ChooseSide room={room} />;
  }
  return <Lobby room={room} />;
}

// ------------------------------------------------------------------ choose a side

function ChooseSide({ room }: { room: RoomInfo }) {
  const join = useMutation(api.rooms.join);
  const replaceBot = useMutation(api.rooms.replaceBot);
  const inProgress = room.status === "playing";
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const seats = room.seats as SeatInfo[];
  const hostSeat = Math.max(
    0,
    seats.findIndex((s) => s.isHost),
  );
  const partnerSeat = (hostSeat + 2) % 4;
  // Prefer an empty rival seat over one a bot is holding.
  const rivalSeats = [(hostSeat + 1) % 4, (hostSeat + 3) % 4]
    .filter((s) => isOpen(seats[s]))
    .sort((a, b) => Number(seats[a]?.kind === "bot") - Number(seats[b]?.kind === "bot"));

  const choose = async (seat: number) => {
    setBusy(true);
    setError(null);
    try {
      if (inProgress) await replaceBot({ token: getToken(), code: room.code, seat });
      else await join({ token: getToken(), code: room.code, seat });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Screen>
      <header className="flex flex-col items-center gap-1 pt-4 text-center">
        <p className="text-[15px] font-semibold uppercase tracking-wide text-white/65">
          {t.room.title(room.code)}
        </p>
        <h1 className="text-[28px] leading-tight font-extrabold text-balance">
          {t.room.chooseTitle(room.hostName)}
        </h1>
        <p className="text-[18px] text-balance text-white/80">
          {inProgress ? t.room.chooseInProgress : t.room.chooseSubtitle}
        </p>
      </header>

      <div className="flex flex-col gap-3">
        <SideOption
          tone="us"
          title={t.room.withHost(room.hostName)}
          hint={isOpen(seats[partnerSeat]) ? t.room.withHostHint : t.room.sideFull}
          disabled={busy || !isOpen(seats[partnerSeat])}
          onPress={() => void choose(partnerSeat)}
          icon={<PairIcon />}
        />
        <SideOption
          tone="them"
          title={t.room.againstHost(room.hostName)}
          hint={rivalSeats.length > 0 ? t.room.againstHostHint : t.room.sideFull}
          disabled={busy || rivalSeats.length === 0}
          onPress={() => void choose(rivalSeats[0] as number)}
          icon={<VersusIcon />}
        />
      </div>

      {error && (
        <p role="alert" className="text-center text-[17px] font-semibold text-[#ffb4b4]">
          {error}
        </p>
      )}

      <SeatMap seats={seats} viewerSeat={hostSeat} />
    </Screen>
  );
}

function SideOption(props: {
  tone: "us" | "them";
  title: string;
  hint: string;
  disabled: boolean;
  onPress: () => void;
  icon: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={props.onPress}
      disabled={props.disabled}
      className={`flex min-h-[84px] items-center gap-4 rounded-3xl border-2 px-5 py-4 text-left transition-[scale] duration-150 active:scale-[0.96] disabled:opacity-45 ${
        props.tone === "us" ? "border-us bg-us/15" : "border-them bg-them/15"
      }`}
    >
      <span
        aria-hidden="true"
        className={`grid size-12 shrink-0 place-items-center rounded-full ${
          props.tone === "us" ? "bg-us-strong" : "bg-them-strong"
        }`}
      >
        {props.icon}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-[20px] font-extrabold">{props.title}</span>
        <span className="text-[16px] text-white/75">{props.hint}</span>
      </span>
    </button>
  );
}

// ------------------------------------------------------------------ lobby

function Lobby({ room }: { room: RoomInfo }) {
  const navigate = useNavigate();
  const token = getToken();
  const code = room.code;
  const takeSeat = useMutation(api.rooms.takeSeat);
  const setBot = useMutation(api.rooms.setBot);
  const fillWithBots = useMutation(api.rooms.fillWithBots);
  const start = useMutation(api.rooms.start);
  const leave = useMutation(api.rooms.leave);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const seats = room.seats as SeatInfo[];

  const run = (p: Promise<unknown>) => p.catch((err) => setError(errorMessage(err)));
  const url = `${window.location.origin}/sala/${code}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(t.room.inviteMessage(url, code))}`;
  const filled = seats.filter((s) => s.kind !== "empty").length;
  const anyEmpty = filled < 4;

  const copy = () =>
    void navigator.clipboard?.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });

  const seatActions = (seat: number, info: SeatInfo) => {
    if (!room.isHost || info.kind === "human") return null;
    return info.kind === "empty" ? (
      <SeatButton
        label={`+ ${t.room.addBot}`}
        aria={t.room.addBotLabel}
        onPress={() => run(setBot({ token, code, seat, bot: true }))}
      />
    ) : (
      <SeatButton
        label={t.room.removeBot}
        aria={t.room.removeBotLabel}
        onPress={() => run(setBot({ token, code, seat, bot: false }))}
      />
    );
  };
  const sit = (seat: number) => run(takeSeat({ token, code, seat }));

  return (
    <Screen>
      <header className="grid grid-cols-[44px_1fr_44px] items-center pt-1">
        <button
          type="button"
          aria-label={t.room.leave}
          title={t.room.leave}
          onClick={() => void leave({ token, code }).finally(() => navigate("/"))}
          className="grid size-11 place-items-center rounded-full bg-felt-950/50"
        >
          <svg
            aria-hidden="true"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <h1 className="text-center text-[24px] font-extrabold">{t.room.title(code)}</h1>
        <span aria-hidden="true" />
      </header>

      <Panel className="flex flex-col gap-1 p-4">
        <a
          href={whatsapp}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl bg-[#25d366] px-3 text-[18px] font-bold whitespace-nowrap text-ink-black"
        >
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.6-.3Z" />
          </svg>
          {t.room.invite}
        </a>
        <button
          type="button"
          onClick={copy}
          className="min-h-[44px] text-[16px] text-white/80 underline underline-offset-4"
        >
          {copied ? t.room.copied : t.room.copyLink}
        </button>
      </Panel>

      <div className="flex flex-col gap-2">
        <SeatMap seats={seats} viewerSeat={room.mySeat} actions={seatActions} onSit={sit} />
        <p className="text-center text-[15px] text-white/65">{t.room.teamsNote}</p>
      </div>

      {error && (
        <p role="alert" className="text-center text-[17px] font-semibold text-[#ffb4b4]">
          {error}
        </p>
      )}

      <div className="sticky bottom-0 -mx-5 mt-auto flex flex-col gap-2.5 bg-felt-900/95 px-5 pt-3 pb-[max(10px,env(safe-area-inset-bottom))] shadow-[0_-12px_24px_rgb(0_0_0/0.25)] backdrop-blur">
        {room.isHost ? (
          <>
            <p role="status" className="text-center text-[15px] text-white/75 tabular-nums">
              {t.room.seatsFilled(filled)}
            </p>
            {anyEmpty ? (
              <Button onClick={() => run(fillWithBots({ token, code }))}>{t.room.fillWithBots}</Button>
            ) : (
              <Button onClick={() => run(start({ token, code }))}>{t.room.start}</Button>
            )}
          </>
        ) : (
          <p role="status" className="py-3 text-center text-[18px]">
            {t.room.waitingHost(room.hostName)}
          </p>
        )}
      </div>
    </Screen>
  );
}

function SeatButton({ label, aria, onPress }: { label: string; aria: string; onPress: () => void }) {
  return (
    <button
      type="button"
      aria-label={aria}
      onClick={onPress}
      className="min-h-[36px] rounded-full bg-white/12 px-3 text-[14px] font-semibold shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)]"
    >
      {label}
    </button>
  );
}

// ------------------------------------------------------------------ table diagram

/**
 * The four seats around a table, seen from `viewerSeat` (bottom). Partner sits across,
 * rivals on the sides; colors follow the viewer's team.
 */
function SeatMap({
  seats,
  viewerSeat,
  actions,
  onSit,
}: {
  seats: SeatInfo[];
  viewerSeat: number;
  actions?: (seat: number, info: SeatInfo) => ReactNode;
  /** When set, tapping an open seat (empty or a bot's) moves the viewer there. */
  onSit?: (seat: number) => void;
}) {
  const at = (offset: number) => (viewerSeat + offset) % 4;
  const spot = (seat: number, area: string) => (
    <div className={`flex justify-center ${area}`}>
      <SeatSpot
        info={seats[seat] as SeatInfo}
        role={seat === viewerSeat ? "self" : seat % 2 === viewerSeat % 2 ? "partner" : "rival"}
        actions={actions?.(seat, seats[seat] as SeatInfo)}
        onSit={onSit && seat !== viewerSeat && isOpen(seats[seat]) ? () => onSit(seat) : undefined}
      />
    </div>
  );
  return (
    // minmax(0, …) lets columns shrink below their content, so the diagram never outgrows the screen.
    <div className="relative grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1fr)] grid-rows-[auto_auto_auto] items-center gap-x-1 gap-y-2">
      {spot(at(2), "col-start-2 row-start-1")}
      {spot(at(1), "col-start-1 row-start-2")}
      <div className="col-start-2 row-start-2 grid aspect-[4/3] place-items-center rounded-[28px] border-2 border-felt-line/70 bg-felt-700 shadow-[inset_0_6px_18px_rgb(0_0_0/0.35)]">
        <span className="text-[14px] font-bold uppercase tracking-[0.2em] text-white/55">
          {t.room.tableCenter}
        </span>
      </div>
      {spot(at(3), "col-start-3 row-start-2")}
      {spot(at(0), "col-start-2 row-start-3")}
    </div>
  );
}

function SeatSpot({
  info,
  role,
  actions,
  onSit,
}: {
  info: SeatInfo;
  role: "self" | "partner" | "rival";
  actions: ReactNode;
  onSit?: () => void;
}) {
  const team = role === "rival" ? "them" : "us";
  const name =
    info.kind === "human"
      ? info.isMe
        ? t.room.you
        : info.name
      : info.kind === "bot"
        ? t.room.bot
        : t.room.empty;
  const roleLabel = role === "rival" ? t.room.opponent : role === "partner" ? t.room.partner : null;
  return (
    <div className="flex min-w-0 flex-col items-center gap-1 text-center">
      <Avatar
        onSit={onSit}
        className={`grid size-12 place-items-center rounded-full text-[20px] font-extrabold ${
          info.kind === "empty"
            ? "border-2 border-dashed border-white/40 text-white/50"
            : team === "us"
              ? "bg-us-strong ring-[3px] ring-us"
              : "bg-them-strong ring-[3px] ring-them"
        }`}
      >
        {info.kind === "empty" ? (
          "+"
        ) : info.kind === "bot" ? (
          <BotIcon />
        ) : (
          (info.name ?? "?").slice(0, 1).toUpperCase()
        )}
      </Avatar>
      <span className="max-w-full truncate text-[16px] leading-tight font-bold">{name}</span>
      {onSit && info.kind === "empty" && (
        <span className="text-[12px] leading-tight font-semibold text-turn">{t.room.tapToSit}</span>
      )}
      {(roleLabel || info.isHost) && (
        <span className="text-[13px] leading-tight text-white/65">
          {[roleLabel, info.isHost ? t.room.hostTag : null].filter(Boolean).join(" · ")}
        </span>
      )}
      {actions}
    </div>
  );
}

/** The seat's avatar; a button when the viewer can move into that seat. */
function Avatar({
  onSit,
  className,
  children,
}: {
  onSit?: () => void;
  className: string;
  children: ReactNode;
}) {
  if (!onSit) {
    return (
      <span aria-hidden="true" className={className}>
        {children}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onSit}
      aria-label={t.room.sitHereLabel}
      className={`${className} transition-[scale] duration-150 active:scale-[0.96]`}
    >
      {children}
    </button>
  );
}

function BotIcon() {
  return (
    <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2a1.5 1.5 0 0 1 .75 2.8V6H17a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3h4.25V4.8A1.5 1.5 0 0 1 12 2ZM9 11a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm6 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm-6 5v1h6v-1H9ZM1 11h2v4H1v-4Zm20 0h2v4h-2v-4Z" />
    </svg>
  );
}

function PairIcon() {
  return (
    <svg
      aria-hidden="true"
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="9" cy="8" r="3.2" />
      <circle cx="16.5" cy="9" r="2.6" />
      <path d="M3 20a6 6 0 0 1 12 0M14 20a5 5 0 0 1 7.5-4.3" />
    </svg>
  );
}

function VersusIcon() {
  return (
    <svg
      aria-hidden="true"
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 5l7 7M4 5h4M4 5v4M20 5l-7 7M20 5h-4M20 5v4M6 19l3-3M18 19l-3-3" />
    </svg>
  );
}
