import { useConvex, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { t } from "../../i18n/pt-BR";
import { errorMessage } from "../../lib/errors";
import { getToken } from "../../lib/session";
import { Button } from "../../ui/Button";
import { Panel } from "../../ui/Panel";
import { Screen } from "../../ui/Screen";

/** Public tables being set up or played. People ask to sit; the host lets them in. */
export function OpenTablesScreen() {
  const navigate = useNavigate();
  const tables = useOpenTables();
  const requestJoin = useMutation(api.rooms.requestJoin);
  const [asking, setAsking] = useState<{
    requestId: Id<"joinRequests">;
    roomId: Id<"rooms">;
    host: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ask = (roomId: Id<"rooms">, host: string) => {
    setError(null);
    requestJoin({ token: getToken(), roomId })
      .then((requestId) => {
        setAsking({ requestId, roomId, host });
        tables.refresh();
      })
      .catch((err) => setError(errorMessage(err)));
  };

  return (
    <Screen dense>
      <header className="grid grid-cols-[44px_1fr_44px] items-center">
        <button
          type="button"
          aria-label={t.tables.back}
          title={t.tables.back}
          onClick={() => navigate("/")}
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
        <h1 className="text-center text-[24px] font-extrabold">{t.tables.title}</h1>
        <span aria-hidden="true" />
      </header>

      {error && (
        <p role="alert" className="text-center text-[17px] font-semibold text-[#ffb4b4]">
          {error}
        </p>
      )}

      {tables.list === undefined ? (
        <p role="status" className="py-10 text-center text-[20px]">
          {t.loading}
        </p>
      ) : tables.list.length === 0 ? (
        <Panel className="flex flex-col items-center gap-1 text-center">
          <p className="text-[20px] font-bold">{t.tables.empty}</p>
          <p className="text-[16px] text-balance text-white/70">{t.tables.emptyHint}</p>
        </Panel>
      ) : (
        <ul className="flex flex-col gap-3">
          {tables.list.map((table) => (
            <li
              key={table.roomId}
              className="flex flex-col gap-3 rounded-2xl bg-felt-950/45 p-4 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]"
            >
              <div className="flex items-start gap-3">
                <div className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="truncate text-[20px] font-extrabold">
                    {t.tables.tableOf(table.hostName)}
                  </span>
                  <span className="text-[16px] text-white/75">
                    {table.playing ? t.tables.playing : t.tables.waiting}
                  </span>
                </div>
                <span className="shrink-0 rounded-full bg-white/12 px-3 py-1 text-[18px] font-extrabold tabular-nums">
                  <span aria-hidden="true">{t.tables.people(table.people)}</span>
                  <span className="sr-only">{t.tables.peopleLabel(table.people)}</span>
                </span>
              </div>
              <ul className="flex flex-col gap-1.5">
                <TeamNames color="bg-us" label={t.tables.blueTeam} names={table.teams.blue} />
                <TeamNames color="bg-them" label={t.tables.redTeam} names={table.teams.red} />
              </ul>
              {asking?.roomId === table.roomId ? (
                // The answer shows right where they asked.
                <AskingCard requestId={asking.requestId} host={asking.host} onDone={() => setAsking(null)} />
              ) : table.code ? (
                <Button variant="secondary" onClick={() => navigate(`/sala/${table.code}`)}>
                  {t.tables.open}
                </Button>
              ) : table.requested ? (
                <p className="py-2 text-center text-[17px] font-semibold text-white/75">{t.tables.asked}</p>
              ) : asking ? null : (
                <Button disabled={!table.hasSeat} onClick={() => ask(table.roomId, table.hostName)}>
                  {table.hasSeat ? t.tables.ask : t.tables.full}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Screen>
  );
}

/** The people on one side of a table, after a dot in the team's color. Nobody there: no line. */
function TeamNames({ color, label, names }: { color: string; label: string; names: string[] }) {
  if (names.length === 0) return null;
  return (
    <li className="flex items-baseline gap-2.5 text-[18px] leading-snug font-semibold">
      <span aria-hidden="true" className={`size-3 shrink-0 rounded-full ${color}`} />
      <span className="min-w-0 break-words">
        <span className="sr-only">{label}: </span>
        {names.join(t.tables.and)}
      </span>
    </li>
  );
}

const REFRESH_MS = 15_000;

/**
 * The open tables, loaded once and refreshed every few seconds while the screen is visible.
 * Not a live subscription: it checks who is online, and live it would re-run on every
 * heartbeat of every player at a listed table.
 */
function useOpenTables() {
  const convex = useConvex();
  const [list, setList] = useState<FunctionReturnType<typeof api.rooms.listOpen>>();
  const refresh = useCallback(() => {
    void convex
      .query(api.rooms.listOpen, { token: getToken() })
      .then(setList)
      .catch(() => {});
  }, [convex]);
  useEffect(() => {
    refresh();
    const timer = setInterval(() => document.visibilityState === "visible" && refresh(), REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refresh]);
  return { list, refresh };
}

/** Follows a request: waits for the host, then goes to the table to pick a free seat. */
function AskingCard({
  requestId,
  host,
  onDone,
}: {
  requestId: Id<"joinRequests">;
  host: string;
  onDone: () => void;
}) {
  const navigate = useNavigate();
  const request = useQuery(api.rooms.myRequest, { token: getToken(), requestId });
  const cancel = useMutation(api.rooms.cancelRequest);
  useEffect(() => {
    if (request?.status === "approved" && request.code) navigate(`/sala/${request.code}`);
  }, [request, navigate]);

  const answered = request?.status === "refused" || request?.status === "gone" || request === null;
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <p role="status" className="text-[19px] font-bold text-balance">
        {request?.status === "refused"
          ? t.tables.refused(host)
          : answered
            ? t.tables.gone
            : t.tables.waitingAnswer(host)}
      </p>
      {answered ? (
        <Button variant="secondary" onClick={onDone}>
          {t.actions.backToList}
        </Button>
      ) : (
        <Button
          variant="secondary"
          onClick={() => {
            void cancel({ token: getToken(), requestId });
            onDone();
          }}
        >
          {t.tables.cancel}
        </Button>
      )}
    </div>
  );
}

/**
 * Mounted once for the whole app: a host gets asked about anyone who wants to sit at their
 * table, wherever they are (lobby or mid-game).
 */
export function JoinRequestPrompt() {
  const pending = useQuery(api.rooms.pendingRequests, { token: getToken() });
  const answer = useMutation(api.rooms.answerRequest);
  const first = pending?.[0];
  if (!first) return null;
  const reply = (approve: boolean) => void answer({ token: getToken(), requestId: first.requestId, approve });
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
      <div
        role="alertdialog"
        aria-labelledby="join-request-title"
        aria-describedby="join-request-body"
        className="w-[min(92vw,440px)] rounded-3xl bg-felt-900 p-5 text-white shadow-2xl"
      >
        <h2 id="join-request-title" className="text-center text-[24px] font-extrabold text-balance">
          {t.tables.approvedTitle(first.name)}
        </h2>
        <p id="join-request-body" className="mt-2 text-center text-[18px] text-balance text-white/80">
          {t.tables.approvedBody(first.name)}
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <Button onClick={() => reply(true)}>{t.tables.allow}</Button>
          <Button variant="secondary" onClick={() => reply(false)}>
            {t.tables.refuse}
          </Button>
        </div>
      </div>
    </div>
  );
}
