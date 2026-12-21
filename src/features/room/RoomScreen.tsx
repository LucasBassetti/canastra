import { useMutation, useQuery } from "convex/react";
import { type ReactNode, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api } from "../../../convex/_generated/api";
import { t } from "../../i18n/pt-BR";
import { errorMessage } from "../../lib/errors";
import { isIOS, isStandalone } from "../../lib/installPrompt";
import { getSavedName, getToken } from "../../lib/session";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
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
        <OpenInAppTip code={code.toUpperCase()} />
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
    <Screen dense>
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

      <OpenInAppTip code={room.code} />

      {error && (
        <p role="alert" className="text-center text-[17px] font-semibold text-[#ffb4b4]">
          {error}
        </p>
      )}

      <TeamSeats
        compact
        seats={seats}
        viewerSeat={hostSeat}
        titles={[t.room.hostTeam(room.hostName), t.room.rivalTeam]}
      />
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
  usePresence(room.code);
  const token = getToken();
  const code = room.code;
  const moveSeat = useMutation(api.rooms.moveSeat);
  const removePlayer = useMutation(api.rooms.removePlayer);
  const setPrivate = useMutation(api.rooms.setPrivate);
  const setBot = useMutation(api.rooms.setBot);
  const fillWithBots = useMutation(api.rooms.fillWithBots);
  const start = useMutation(api.rooms.start);
  const leave = useMutation(api.rooms.leave);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Seat whose occupant is being moved: the other seats then offer "Mover pra cá".
  const [moving, setMoving] = useState<number | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const seats = room.seats as SeatInfo[];
  const movingInfo = moving === null ? undefined : seats[moving];
  // The person left (or was moved by the host) meanwhile: stop.
  useEffect(() => {
    if (moving !== null && movingInfo?.kind !== "human") setMoving(null);
  }, [moving, movingInfo]);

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

  const nameOf = (info: SeatInfo) => (info.isMe ? t.room.you : (info.name ?? ""));
  // A guest moves only to a seat without a person; the host can swap anyone.
  const canMoveTo = (seat: number) => room.isHost || seats[seat]?.kind !== "human";
  const moveTo = (to: number) => {
    if (moving === null) return;
    const from = moving;
    setMoving(null);
    void run(moveSeat({ token, code, from, to }));
  };

  const seatActions = (seat: number, info: SeatInfo) => {
    if (moving !== null) {
      if (seat === moving)
        return (
          <SeatButton label={t.actions.cancel} aria={t.actions.cancel} onPress={() => setMoving(null)} />
        );
      if (!canMoveTo(seat)) return null;
      return (
        <SeatButton
          strong
          label={t.room.moveHere}
          aria={t.room.moveHereLabel(movingInfo?.isMe ? t.room.you : (movingInfo?.name ?? ""))}
          onPress={() => moveTo(seat)}
        />
      );
    }
    if (info.kind === "human") {
      if (info.isMe)
        return <SeatButton label={t.room.move} aria={t.room.moveMeLabel} onPress={() => setMoving(seat)} />;
      if (!room.isHost) return null;
      return (
        <>
          <SeatButton
            label={t.room.move}
            aria={t.room.moveLabel(nameOf(info))}
            onPress={() => setMoving(seat)}
          />
          {!info.isHost && (
            <SeatButton
              label={t.room.remove}
              aria={t.room.removeLabel(nameOf(info))}
              onPress={() => setRemoving(seat)}
            />
          )}
        </>
      );
    }
    if (!room.isHost) return null;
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
  const sit = (seat: number) => run(moveSeat({ token, code, from: room.mySeat, to: seat }));
  const removingInfo = removing === null ? undefined : seats[removing];

  return (
    <Screen dense>
      <header className="grid grid-cols-[44px_1fr_44px] items-center">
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

      {/* Invite: one row, so the seats and the start button fit on one screen. */}
      <div className="grid grid-cols-[1.4fr_1fr] gap-2">
        <a
          href={whatsapp}
          target="_blank"
          rel="noreferrer"
          aria-label={t.room.invite}
          className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl bg-[#25d366] px-3 text-[18px] font-bold whitespace-nowrap text-ink-black transition-[scale] duration-150 active:scale-[0.96]"
        >
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.6-.3Z" />
          </svg>
          {t.room.inviteShort}
        </a>
        <button
          type="button"
          onClick={copy}
          className="min-h-[56px] rounded-2xl bg-white/10 px-3 text-[17px] font-bold whitespace-nowrap shadow-[inset_0_0_0_2px_rgb(255_255_255/0.25)] transition-[scale] duration-150 active:scale-[0.96]"
        >
          {copied ? t.room.copied : t.room.copyLinkShort}
        </button>
      </div>

      {room.isHost && (
        // Settings describe the on state: on = the table shows in the open tables list.
        <button
          type="button"
          role="switch"
          aria-checked={!room.isPrivate}
          onClick={() => run(setPrivate({ token, code, private: !room.isPrivate }))}
          className="flex min-h-[56px] items-center gap-3 rounded-2xl bg-felt-950/45 px-4 py-2 text-left shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]"
        >
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="text-[17px] font-bold">{t.tables.listed}</span>
            <span className="text-[14px] text-white/70">{t.tables.listedHint}</span>
          </span>
          <span
            aria-hidden="true"
            className={`relative h-8 w-14 shrink-0 rounded-full transition-[background-color] duration-150 ${
              room.isPrivate ? "bg-white/20" : "bg-turn"
            }`}
          >
            <span
              className={`absolute top-1 size-6 rounded-full bg-white shadow transition-[translate] duration-150 ${
                room.isPrivate ? "translate-x-1" : "translate-x-7"
              }`}
            />
          </span>
        </button>
      )}

      {moving !== null && (
        <p role="status" className="text-center text-[17px] font-semibold text-balance">
          {movingInfo?.isMe ? t.room.moveMeHint : t.room.moveHint(movingInfo?.name ?? "")}
        </p>
      )}

      <TeamSeats
        seats={seats}
        viewerSeat={room.mySeat}
        actions={seatActions}
        onSit={moving === null ? sit : undefined}
        selectedSeat={moving ?? undefined}
      />

      <Dialog open={removing !== null} onClose={() => setRemoving(null)} labelledBy="remove-title">
        <h2 id="remove-title" className="text-center text-[24px] font-extrabold text-balance">
          {t.room.removeTitle(removingInfo?.name ?? "")}
        </h2>
        <p className="mt-2 text-center text-[18px] text-balance text-white/80">
          {t.room.removeBody(removingInfo?.name ?? "")}
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <Button
            onClick={() => {
              if (removing !== null) void run(removePlayer({ token, code, seat: removing }));
              setRemoving(null);
            }}
          >
            {t.room.removeConfirm}
          </Button>
          <Button variant="secondary" onClick={() => setRemoving(null)}>
            {t.actions.cancel}
          </Button>
        </div>
      </Dialog>

      {error && (
        <p role="alert" className="text-center text-[17px] font-semibold text-[#ffb4b4]">
          {error}
        </p>
      )}

      {/*
        Footer pinned to the bottom edge: it cancels the screen's bottom padding and adds its own
        (room for the home indicator in the installed app), and fades into the page instead of
        drawing a box, so it looks the same in the browser and the home-screen app.
      */}
      <div className="sticky bottom-0 -mx-5 -mb-[max(24px,env(safe-area-inset-bottom))] mt-auto flex flex-col gap-2.5 bg-linear-to-t from-felt-900 from-70% to-felt-900/0 px-5 pt-8 pb-[max(16px,env(safe-area-inset-bottom))]">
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

function SeatButton({
  label,
  aria,
  onPress,
  strong = false,
}: {
  label: string;
  aria: string;
  onPress: () => void;
  /** The one action that matters right now (moving someone: where to). */
  strong?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={aria}
      onClick={onPress}
      className={`min-h-[36px] rounded-full px-3 text-[14px] font-semibold whitespace-nowrap transition-[scale] duration-150 active:scale-[0.96] ${
        strong ? "bg-turn text-ink-black" : "bg-white/12 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)]"
      }`}
    >
      {label}
    </button>
  );
}

// ------------------------------------------------------------------ seats by team

/**
 * The four seats as two team cards, colored like the game table: the viewer's team ("Nós")
 * first, then the rivals ("Eles"). Each seat is one row with its actions on the right.
 */
function TeamSeats({
  seats,
  viewerSeat,
  titles = [t.table.us, t.table.them],
  actions,
  onSit,
  selectedSeat,
  compact = false,
}: {
  seats: SeatInfo[];
  /** The seat whose occupant is being moved: outlined. */
  selectedSeat?: number;
  /** Read-only overview: both teams side by side, names only. */
  compact?: boolean;
  viewerSeat: number;
  titles?: [string, string];
  actions?: (seat: number, info: SeatInfo) => ReactNode;
  /** When set, open seats (empty or a bot's) offer "Sentar" to move the viewer there. */
  onSit?: (seat: number) => void;
}) {
  const teams: Array<{ tone: "us" | "them"; title: string; order: number[] }> = [
    { tone: "us", title: titles[0], order: [viewerSeat, (viewerSeat + 2) % 4] },
    { tone: "them", title: titles[1], order: [(viewerSeat + 1) % 4, (viewerSeat + 3) % 4] },
  ];
  return (
    <div className={compact ? "grid grid-cols-2 gap-2" : "flex flex-col gap-3"}>
      {teams.map((team) => (
        <section
          key={team.tone}
          aria-label={team.title}
          className={`rounded-2xl border-2 p-2 ${team.tone === "us" ? "border-us bg-us/12" : "border-them bg-them/12"}`}
        >
          <h2
            className={`mb-1 ml-1 inline-block rounded-full px-3 py-0.5 text-[15px] font-extrabold ${
              team.tone === "us" ? "bg-us-strong" : "bg-them-strong"
            }`}
          >
            {team.title}
          </h2>
          <ul className="flex flex-col">
            {team.order.map((seat) => (
              <SeatRow
                key={seat}
                info={seats[seat] as SeatInfo}
                tone={team.tone}
                role={seat === viewerSeat ? "self" : team.tone === "us" ? "partner" : "rival"}
                compact={compact}
                selected={seat === selectedSeat}
                actions={actions?.(seat, seats[seat] as SeatInfo)}
                onSit={onSit && seat !== viewerSeat && isOpen(seats[seat]) ? () => onSit(seat) : undefined}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function SeatRow({
  info,
  tone,
  role,
  actions,
  onSit,
  selected = false,
  compact = false,
}: {
  info: SeatInfo;
  selected?: boolean;
  compact?: boolean;
  tone: "us" | "them";
  role: "self" | "partner" | "rival";
  actions: ReactNode;
  onSit?: () => void;
}) {
  const name =
    info.kind === "human"
      ? info.isMe
        ? t.room.you
        : info.name
      : info.kind === "bot"
        ? t.room.bot
        : t.room.empty;
  const roleLabel = role === "rival" ? t.room.opponent : role === "partner" ? t.room.partner : null;
  const detail = compact
    ? null
    : [roleLabel, info.isHost ? t.room.hostTag : null].filter(Boolean).join(" · ");
  return (
    <li
      className={`flex items-center rounded-xl px-1.5 py-1 ${compact ? "min-h-[44px] gap-2" : "min-h-[52px] gap-3"} ${
        selected ? "bg-white/10 shadow-[inset_0_0_0_2px_var(--color-turn)]" : ""
      }`}
    >
      <span
        aria-hidden="true"
        className={`grid ${compact ? "size-8 text-[15px]" : "size-10"} shrink-0 place-items-center rounded-full text-[18px] font-extrabold ${
          info.kind === "empty"
            ? "border-2 border-dashed border-white/40 text-white/50"
            : tone === "us"
              ? "bg-us-strong"
              : "bg-them-strong"
        }`}
      >
        {info.kind === "empty" ? (
          "+"
        ) : info.kind === "bot" ? (
          <BotIcon />
        ) : (
          (info.name ?? "?").slice(0, 1).toUpperCase()
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className={`truncate text-[17px] font-bold ${info.kind === "empty" ? "text-white/70" : ""}`}>
          {name}
        </span>
        {detail && <span className="truncate text-[13px] text-white/65">{detail}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        {onSit && <SeatButton label={t.room.sit} aria={t.room.sitHereLabel} onPress={onSit} />}
        {actions}
      </span>
    </li>
  );
}

function BotIcon() {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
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

/**
 * On iPhone a link always opens in Safari, even with the game on the home screen (and Safari
 * keeps separate data). Point people who installed it back to the app, with the code to type.
 */
function OpenInAppTip({ code }: { code: string }) {
  if (!isIOS() || isStandalone()) return null;
  return (
    <p className="rounded-2xl bg-felt-950/50 px-4 py-3 text-center text-[16px] text-white/80">
      {t.room.openInAppTip(code)}
    </p>
  );
}

/** While in the lobby, tells the server this person is here (the open tables list shows only
 * tables with someone online). */
function usePresence(code: string) {
  const beat = useMutation(api.players.heartbeat);
  useEffect(() => {
    const send = () => {
      if (document.visibilityState === "visible") void beat({ token: getToken(), code }).catch(() => {});
    };
    send();
    const timer = setInterval(send, 30_000);
    document.addEventListener("visibilitychange", send);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", send);
    };
  }, [beat, code]);
}
