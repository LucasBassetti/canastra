import { useMutation, useQuery } from "convex/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { decodeView, unpackMelds, type WireView } from "../../../engine/codec";
import type { Action } from "../../../engine/types";
import type { PlayerView } from "../../../engine/view";
import { t } from "../../i18n/pt-BR";
import { errorMessage } from "../../lib/errors";
import { getToken } from "../../lib/session";
import { getAutoZoom, saveAutoZoom } from "../../lib/settings";
import { alertYourTurn } from "../../lib/turnAlert";
import { useHeartbeat } from "../../lib/useHeartbeat";
import { useWakeLock } from "../../lib/useWakeLock";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Screen } from "../../ui/Screen";
import { SwitchRow } from "../../ui/SwitchRow";
import { TableScreen } from "../table/TableScreen";
import type { SeatMeta, TableDraft } from "../table/types";
import { useTurnController } from "../table/useTurnController";
import { Microphone } from "../voice/Microphone";
import { useVoice } from "../voice/useVoice";
import { describeEvent } from "./eventText";
import { JoinRoomByLink } from "./JoinRoomByLink";
import { RoundSummaryDialog } from "./RoundSummaryDialog";
import { useShareDraft } from "./useShareDraft";

export function GameScreen() {
  const { gameId } = useParams();
  const id = gameId as Id<"games">;
  const data = useQuery(api.games.view, { token: getToken(), gameId: id, compact: true });
  const packedDraft = useQuery(api.games.draft, { token: getToken(), gameId: id, compact: true });
  // The server sends the draft's melds packed (cards as short codes); unpack once per change.
  const draft = useMemo(
    () =>
      packedDraft
        ? {
            ...packedDraft,
            melds: typeof packedDraft.melds === "string" ? unpackMelds(packedDraft.melds) : packedDraft.melds,
          }
        : packedDraft,
    [packedDraft],
  );
  const navigate = useNavigate();
  // The server sends a compact view (cards as short codes); decode once per update.
  const wireView = data?.view as WireView | undefined;
  const view = useMemo(() => (wireView ? decodeView(wireView) : null), [wireView]);
  useHeartbeat(id);
  useWakeLock();

  // Someone started a new game at this table: follow everyone there.
  const nextGameId = data?.currentGameId && data.currentGameId !== id ? data.currentGameId : null;
  useEffect(() => {
    if (nextGameId) navigate(`/jogo/${nextGameId}`, { replace: true });
  }, [nextGameId, navigate]);

  if (data === undefined || view === null) {
    return (
      <Screen>
        <p role="status" className="m-auto text-[20px]">
          {t.loading}
        </p>
      </Screen>
    );
  }
  return (
    <GameTable
      key={id}
      gameId={id}
      roomCode={data.roomCode}
      view={view}
      seats={withBotNames(data.seats)}
      draft={(draft ?? null) as TableDraft | null}
    />
  );
}

/**
 * Bots go by the name drawn for this game ("Nete"); the robot avatar marks them as bots. Games
 * started before bots had names number them instead ("Robô 1", "Robô 2").
 */
function withBotNames(seats: SeatMeta[]): SeatMeta[] {
  let n = 0;
  return seats.map((s) => (s.isBot ? { ...s, name: s.name ?? `${t.table.bot} ${++n}` } : s));
}

function GameTable({
  gameId,
  roomCode,
  view,
  seats,
  draft,
}: {
  gameId: Id<"games">;
  roomCode: string;
  view: PlayerView;
  seats: SeatMeta[];
  draft: TableDraft | null;
}) {
  const canTalk =
    !seats[view.seat]?.takenOver && seats.some((s, i) => i !== view.seat && !s.isBot && !s.takenOver);
  const voice = useVoice(gameId, roomCode, view.seat, canTalk);
  const microphone = <Microphone state={voice.state} onClick={canTalk ? voice.toggle : undefined} />;
  const rematch = useMutation(api.rooms.rematch);
  const navigate = useNavigate();
  const act = useMutation(api.games.act);
  const [menuOpen, setMenuOpen] = useState(false);
  const [autoZoom, setAutoZoom] = useState(getAutoZoom);

  const send = async (action: Action): Promise<string | null> => {
    try {
      await act({ token: getToken(), gameId, expectedVersion: view.version, action });
      return null;
    } catch (err) {
      return errorMessage(err);
    }
  };
  const controller = useTurnController(view, send);
  useShareDraft(gameId, view, controller.isMyTurn ? controller.stagedPlays : []);

  const wasMyTurn = useRef(controller.isMyTurn);
  useEffect(() => {
    if (controller.isMyTurn && !wasMyTurn.current) alertYourTurn();
    wasMyTurn.current = controller.isMyTurn;
  }, [controller.isMyTurn]);

  const summary = view.history.at(-1);
  const showSummary = view.status !== "playing" && summary !== undefined;

  return (
    <>
      {voice.message && (
        <div
          role="alert"
          className="fixed inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-50 mx-auto flex max-w-[480px] items-center gap-2 rounded-2xl border border-white/20 bg-felt-950 py-2 pr-1 pl-4 text-[16px] leading-snug font-semibold text-white shadow-lg"
        >
          <p className="flex-1">{voice.message}</p>
          {voice.unlock ? (
            <button
              type="button"
              onClick={voice.unlock}
              className="mr-1 min-h-11 shrink-0 rounded-xl bg-turn px-3 text-ink-black"
            >
              {t.voice.unlock}
            </button>
          ) : (
            <button
              type="button"
              aria-label={t.voice.dismiss}
              onClick={voice.dismiss}
              className="size-10 shrink-0 text-[22px] text-white/75"
            >
              ×
            </button>
          )}
        </div>
      )}
      <TableScreen
        microphone={microphone}
        speaking={voice.speaking}
        view={view}
        seats={seats}
        controller={controller}
        lastEvent={
          draft && draft.seat !== view.seat
            ? t.table.drafting
            : describeEvent(view.log.at(-1), seats, view.seat)
        }
        draft={draft && draft.seat !== view.seat ? draft : null}
        onMenu={() => setMenuOpen(true)}
        autoZoom={autoZoom}
      />

      {showSummary && (
        <RoundSummaryDialog
          microphone={voice.state !== "off" ? microphone : null}
          summary={summary}
          myTeam={view.team}
          mySeat={view.seat}
          seats={seats}
          gameOver={view.status === "gameOver" && view.winner ? { winner: view.winner } : null}
          onNext={() => void send({ type: "startNextRound" })}
          onHome={() => navigate("/")}
          onRematch={() =>
            void rematch({ token: getToken(), gameId })
              .then((next) => navigate(`/jogo/${next}`, { replace: true }))
              .catch(() => {})
          }
        />
      )}

      <Dialog
        open={controller.confirmGoOut.open}
        onClose={controller.confirmGoOut.cancel}
        labelledBy="go-out-title"
      >
        <h2 id="go-out-title" className="text-center text-[24px] font-extrabold">
          {t.hints.confirmGoOut}
        </h2>
        <div className="mt-5 flex flex-col gap-2">
          <Button onClick={controller.confirmGoOut.confirm}>{t.actions.goOut}</Button>
          <Button variant="secondary" onClick={controller.confirmGoOut.cancel}>
            {t.actions.cancel}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        labelledBy="menu-title"
        closeLabel={t.table.closeMenu}
      >
        {/* Side padding keeps the centered title clear of the ✕ in the corner. */}
        <h2 id="menu-title" className="px-12 text-center text-[24px] leading-[44px] font-extrabold">
          {t.table.round(view.roundNumber)}
        </h2>
        <RoomCodeCard code={roomCode} />
        <div className="mt-2">
          <SwitchRow
            label={t.menu.autoZoom}
            hint={t.menu.autoZoomHint}
            checked={autoZoom}
            onChange={(on) => {
              setAutoZoom(on);
              saveAutoZoom(on);
            }}
          />
        </div>
        <div className="mt-4 flex flex-col gap-2">
          {voice.state !== "off" && (
            <>
              {voice.participants.map((other) => (
                <SwitchRow
                  key={other}
                  label={t.voice.listen(seats[other]?.name ?? "")}
                  hint=""
                  checked={!voice.silenced.includes(other)}
                  onChange={(on) => voice.listen(other, on)}
                />
              ))}
              <Button variant="secondary" onClick={() => voice.leave()}>
                {t.voice.leave}
              </Button>
            </>
          )}
          <Button variant="secondary" onClick={() => window.location.reload()}>
            {t.menu.reload}
          </Button>
          <JoinRoomByLink onDone={() => setMenuOpen(false)} />
          <Button variant="ghost" onClick={() => navigate("/")}>
            {t.table.leaveGame}
          </Button>
        </div>
      </Dialog>
    </>
  );
}

/** The table's code, so someone can be invited mid-game (they take a bot's seat). */
function RoomCodeCard({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    void navigator.clipboard?.writeText(`${window.location.origin}/sala/${code}`).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  return (
    <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-felt-950/60 py-2.5 ps-4 pe-2.5">
      <p className="flex flex-col leading-tight">
        <span className="text-[15px] text-white/70">{t.room.codeIs}</span>
        <span className="text-[28px] font-extrabold tracking-[0.16em]">{code}</span>
      </p>
      <button
        type="button"
        onClick={copy}
        className="min-h-[48px] rounded-xl bg-white/10 px-4 text-[16px] font-bold whitespace-nowrap shadow-[inset_0_0_0_2px_rgb(255_255_255/0.25)] transition-[scale] duration-150 active:scale-[0.96]"
      >
        <span aria-live="polite">{copied ? t.room.copied : t.room.copyLinkShort}</span>
      </button>
    </div>
  );
}
