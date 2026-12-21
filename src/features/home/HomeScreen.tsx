import { useMutation } from "convex/react";
import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../../../convex/_generated/api";
import { t } from "../../i18n/pt-BR";
import { errorMessage } from "../../lib/errors";
import { isStandalone } from "../../lib/installPrompt";
import { parseRoomCode } from "../../lib/roomCode";
import { getSavedName, getToken, saveName } from "../../lib/session";
import { Button } from "../../ui/Button";
import { Panel } from "../../ui/Panel";
import { Screen } from "../../ui/Screen";

const inputClass =
  "min-h-[56px] w-full rounded-2xl border-2 border-white/40 bg-felt-950/60 px-4 text-[22px] text-white placeholder:text-white/50 focus:border-turn focus:outline-none";

/** Asks for the player's name once; reused by the room screen when arriving by link. */
export function NameForm({ onDone }: { onDone: (name: string) => void }) {
  const upsert = useMutation(api.players.upsert);
  const [name, setName] = useState(getSavedName());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return setError(t.errors.byCode.NAME_REQUIRED ?? "");
    setBusy(true);
    try {
      await upsert({ token: getToken(), name: clean });
      saveName(clean);
      onDone(clean);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <label htmlFor="player-name" className="text-[22px] font-bold">
        {t.home.nameLabel}
      </label>
      <input
        id="player-name"
        name="name"
        autoComplete="given-name"
        maxLength={20}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={t.home.namePlaceholder}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "name-error" : undefined}
        className={inputClass}
      />
      {error && (
        <p id="name-error" className="text-[17px] font-semibold text-[#ffb4b4]">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {t.home.continue}
      </Button>
    </form>
  );
}

export function HomeScreen() {
  const navigate = useNavigate();
  const upsertPlayer = useMutation(api.players.upsert);
  const createRoom = useMutation(api.rooms.create);
  const [name, setName] = useState(getSavedName());
  const [editingName, setEditingName] = useState(getSavedName() === "");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    try {
      // Make sure the server knows this device first: right after the app opens, the automatic
      // re-registration (useEnsurePlayer) may not have finished yet. Upserting is idempotent.
      const saved = getSavedName();
      if (saved) await upsertPlayer({ token: getToken(), name: saved });
      const roomCode = await createRoom({ token: getToken() });
      navigate(`/sala/${roomCode}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const join = (e: FormEvent) => {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (clean.length !== 4) return setError(t.errors.byCode.ROOM_NOT_FOUND ?? "");
    navigate(`/sala/${clean}`);
  };

  return (
    <Screen>
      <header className="flex flex-col items-center gap-3 pt-6 text-center">
        <img src="/icon.svg" alt="" className="size-20 rounded-[22px] shadow-[0_10px_30px_rgb(0_0_0/0.35)]" />
        <h1 className="text-[38px] leading-none font-extrabold tracking-tight">{t.home.title}</h1>
        <p className="max-w-[30ch] text-[18px] text-balance text-white/80">{t.home.subtitle}</p>
      </header>

      {editingName ? (
        <Panel>
          <NameForm
            onDone={(n) => {
              setName(n);
              setEditingName(false);
            }}
          />
        </Panel>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-12 shrink-0 place-items-center rounded-full bg-us-strong text-[22px] font-extrabold"
            >
              {name.slice(0, 1).toUpperCase()}
            </span>
            <p className="min-w-0 flex-1 truncate text-[24px] font-bold">{t.home.hello(name)}</p>
            <button
              type="button"
              onClick={() => setEditingName(true)}
              className="min-h-[44px] shrink-0 px-1 text-[16px] text-white/75 underline underline-offset-4"
            >
              {t.home.changeName}
            </button>
          </div>

          <Panel className="flex flex-col gap-4">
            <div>
              <h2 className="text-[21px] font-extrabold">{t.home.newTable}</h2>
              <p className="text-[16px] text-white/70">{t.home.newTableHint}</p>
            </div>
            <Button onClick={create} disabled={busy}>
              {t.home.createRoom}
            </Button>
          </Panel>

          <Panel className="flex flex-col gap-4">
            <div>
              <h2 className="text-[21px] font-extrabold">{t.home.openTables}</h2>
              <p className="text-[16px] text-white/70">{t.home.openTablesHint}</p>
            </div>
            <Button variant="secondary" onClick={() => navigate("/mesas")}>
              {t.home.seeOpenTables}
            </Button>
          </Panel>

          <Panel>
            <form onSubmit={join} className="flex flex-col gap-4" noValidate>
              <div>
                <h2 className="text-[21px] font-extrabold">{t.home.joinTitle}</h2>
                <p id="room-code-hint" className="text-[16px] text-white/70">
                  {t.home.joinHint}
                </p>
              </div>
              <label htmlFor="room-code" className="sr-only">
                {t.home.codeLabel}
              </label>
              <div className="flex gap-2">
                <input
                  id="room-code"
                  name="code"
                  autoComplete="off"
                  autoCapitalize="characters"
                  inputMode="text"
                  value={code}
                  // Pasting the whole invite link (or the WhatsApp message) keeps just the code.
                  onChange={(e) =>
                    setCode(
                      parseRoomCode(e.target.value) ??
                        e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z]/g, "")
                          .slice(0, 4),
                    )
                  }
                  placeholder="ABCD"
                  aria-describedby="room-code-hint"
                  className={`${inputClass} min-w-0 flex-1 text-center font-mono text-[28px] tracking-[0.35em] uppercase`}
                />
                <Button type="submit" variant="secondary" block={false} className="shrink-0 px-6">
                  {t.home.join}
                </Button>
              </div>
              {/* In the home-screen app there's no address bar: paste the invite link instead. */}
              {isStandalone() && (
                <button
                  type="button"
                  onClick={() =>
                    void navigator.clipboard
                      .readText()
                      .then((text) => {
                        const pasted = parseRoomCode(text);
                        if (pasted) navigate(`/sala/${pasted}`);
                        else setError(t.menu.badLink);
                      })
                      .catch(() => setError(t.menu.pasteBelow))
                  }
                  className="min-h-[44px] text-[17px] font-semibold text-white/85 underline underline-offset-4"
                >
                  {t.menu.pasteRoomLink}
                </button>
              )}
            </form>
          </Panel>

          {error && (
            <p role="alert" className="text-center text-[17px] font-semibold text-[#ffb4b4]">
              {error}
            </p>
          )}
        </>
      )}

      {/* Already opened from the home screen: no need to offer installing it. */}
      {!isStandalone() && (
        <Link
          to="/instalar"
          className="mt-auto flex items-center justify-center gap-2 py-3 text-[17px] text-white/80 underline underline-offset-4"
        >
          <svg
            aria-hidden="true"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="6" y="2" width="12" height="20" rx="3" />
            <path d="M11 18h2" />
          </svg>
          {t.home.install}
        </Link>
      )}
    </Screen>
  );
}
