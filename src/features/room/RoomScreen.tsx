import { useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api } from "../../../convex/_generated/api";
import { t } from "../../i18n/pt-BR";
import { errorMessage } from "../../lib/errors";
import { getSavedName, getToken } from "../../lib/session";
import { Button } from "../../ui/Button";
import { Screen } from "../../ui/Screen";
import { NameForm } from "../home/HomeScreen";

type SeatInfo = { kind: "empty" | "human" | "bot"; name: string | null; isMe: boolean };

export function RoomScreen() {
  const { code = "" } = useParams();
  const [hasName, setHasName] = useState(getSavedName() !== "");
  const me = useQuery(api.players.me, { token: getToken() });

  if (!hasName || me === null) {
    return (
      <Screen>
        <h1 className="pt-4 text-center text-[32px] font-extrabold">{t.appName}</h1>
        <NameForm onDone={() => setHasName(true)} />
      </Screen>
    );
  }
  if (me === undefined) return <Loading />;
  return <Lobby code={code.toUpperCase()} />;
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

function Lobby({ code }: { code: string }) {
  const navigate = useNavigate();
  const token = getToken();
  const join = useMutation(api.rooms.join);
  const takeSeat = useMutation(api.rooms.takeSeat);
  const setBot = useMutation(api.rooms.setBot);
  const fillWithBots = useMutation(api.rooms.fillWithBots);
  const start = useMutation(api.rooms.start);
  const leave = useMutation(api.rooms.leave);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const joined = useRef(false);

  useEffect(() => {
    if (joined.current) return;
    joined.current = true;
    join({ token, code }).catch((err) => setJoinError(errorMessage(err)));
  }, [join, token, code]);

  const room = useQuery(api.rooms.get, joinError ? "skip" : { token, code });

  useEffect(() => {
    if (room?.status !== "lobby" && room?.gameId && room.mySeat !== -1) navigate(`/jogo/${room.gameId}`);
  }, [room, navigate]);

  if (joinError) {
    return (
      <Screen>
        <p role="alert" className="mt-10 text-center text-[22px] font-bold">
          {joinError}
        </p>
        <Button variant="secondary" onClick={() => navigate("/")}>
          {t.actions.backHome}
        </Button>
      </Screen>
    );
  }
  if (!room) return <Loading />;

  const run = (p: Promise<unknown>) => p.catch((err) => setError(errorMessage(err)));
  const url = `${window.location.origin}/sala/${room.code}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(t.room.inviteMessage(url, room.code))}`;
  const anyEmpty = room.seats.some((s) => s.kind === "empty");
  const mySeat = Math.max(room.mySeat, 0);
  const seatAt = (offset: number) => (mySeat + offset) % 4;

  const seatCard = (seat: number, role: string) => {
    const info = room.seats[seat] as SeatInfo;
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 p-2.5 text-center ${
          seat % 2 === mySeat % 2 ? "border-us bg-us/10" : "border-them bg-them/10"
        }`}
      >
        <span className="text-[15px] font-semibold uppercase tracking-wide text-white/75">{role}</span>
        <span className="text-[20px] font-bold">
          {info.kind === "human"
            ? info.isMe
              ? t.room.you
              : info.name
            : info.kind === "bot"
              ? t.room.bot
              : t.room.empty}
        </span>
        {info.kind === "empty" && (
          <div className="flex w-full flex-col gap-2">
            <button
              type="button"
              onClick={() => run(takeSeat({ token, code, seat }))}
              className="min-h-[44px] rounded-xl border border-white/40 text-[16px] font-semibold"
            >
              {t.room.sitHere}
            </button>
            {room.isHost && (
              <button
                type="button"
                onClick={() => run(setBot({ token, code, seat, bot: true }))}
                className="min-h-[44px] rounded-xl bg-white/15 text-[16px] font-semibold"
              >
                {t.room.addBot}
              </button>
            )}
          </div>
        )}
        {info.kind === "bot" && room.isHost && (
          <button
            type="button"
            onClick={() => run(setBot({ token, code, seat, bot: false }))}
            className="min-h-[44px] w-full rounded-xl border border-white/40 text-[16px] font-semibold"
          >
            {t.room.removeBot}
          </button>
        )}
      </div>
    );
  };

  return (
    <Screen>
      <header className="flex flex-col items-center gap-1 pt-2 text-center">
        <h1 className="text-[28px] font-extrabold">{t.room.title}</h1>
        <p className="text-[17px] text-white/80">{t.room.codeIs}</p>
        <p className="font-mono text-[44px] font-extrabold tracking-[0.25em]">{room.code}</p>
      </header>

      <div className="flex flex-col gap-2">
        <a
          href={whatsapp}
          target="_blank"
          rel="noreferrer"
          className="grid min-h-[56px] place-items-center rounded-2xl bg-[#25d366] px-4 text-[20px] font-bold text-ink-black"
        >
          {t.room.invite}
        </a>
        <button
          type="button"
          onClick={() =>
            void navigator.clipboard?.writeText(url).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2500);
            })
          }
          className="min-h-[48px] text-[17px] underline underline-offset-4"
        >
          {copied ? t.room.copied : t.room.copyLink}
        </button>
      </div>

      <section aria-label={t.room.title} className="flex flex-col gap-3">
        <p className="text-center text-[16px] text-white/80">{t.room.teamsNote}</p>
        <div className="mx-auto w-1/2">{seatCard(seatAt(2), t.room.partner)}</div>
        <div className="grid grid-cols-2 gap-3">
          {seatCard(seatAt(1), t.room.opponent)}
          {seatCard(seatAt(3), t.room.opponent)}
        </div>
        <div className="mx-auto w-1/2">{seatCard(seatAt(0), t.room.you)}</div>
      </section>

      {error && (
        <p role="alert" className="text-center text-[17px] font-semibold text-[#ffb4b4]">
          {error}
        </p>
      )}

      <div className="sticky bottom-0 -mx-5 mt-auto flex flex-col gap-3 bg-felt-900/95 px-5 pt-3 pb-[max(8px,env(safe-area-inset-bottom))] backdrop-blur">
        {room.isHost ? (
          <>
            {anyEmpty && (
              <>
                <p className="text-center text-[17px] text-white/85">{t.room.needFour}</p>
                <Button variant="secondary" onClick={() => run(fillWithBots({ token, code }))}>
                  {t.room.fillWithBots}
                </Button>
              </>
            )}
            <Button disabled={anyEmpty} onClick={() => run(start({ token, code }))}>
              {t.room.start}
            </Button>
          </>
        ) : (
          <p role="status" className="text-center text-[18px]">
            {t.room.waitingHost}
          </p>
        )}
        <Button variant="ghost" onClick={() => void leave({ token, code }).finally(() => navigate("/"))}>
          {t.room.leave}
        </Button>
      </div>
    </Screen>
  );
}
