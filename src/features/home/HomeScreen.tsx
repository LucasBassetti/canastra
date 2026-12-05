import { useMutation } from "convex/react";
import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../../../convex/_generated/api";
import { t } from "../../i18n/pt-BR";
import { errorMessage } from "../../lib/errors";
import { getSavedName, getToken, saveName } from "../../lib/session";
import { Button } from "../../ui/Button";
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
  const createRoom = useMutation(api.rooms.create);
  const [name, setName] = useState(getSavedName());
  const [editingName, setEditingName] = useState(getSavedName() === "");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    try {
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
      <header className="flex flex-col items-center gap-2 pt-4 text-center">
        <h1 className="text-[40px] font-extrabold tracking-tight">{t.home.title}</h1>
        <p className="text-[19px] text-white/85">{t.home.subtitle}</p>
      </header>

      {editingName ? (
        <NameForm
          onDone={(n) => {
            setName(n);
            setEditingName(false);
          }}
        />
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="text-[24px] font-bold">{t.home.hello(name)}</p>
            <button
              type="button"
              onClick={() => setEditingName(true)}
              className="min-h-[44px] px-2 text-[17px] underline underline-offset-4"
            >
              {t.home.changeName}
            </button>
          </div>

          <Button onClick={create} disabled={busy}>
            {t.home.createRoom}
          </Button>

          <form onSubmit={join} className="flex flex-col gap-3 rounded-3xl bg-felt-950/40 p-4" noValidate>
            <h2 className="text-[20px] font-bold">{t.home.joinTitle}</h2>
            <label htmlFor="room-code" className="text-[17px] text-white/85">
              {t.home.codeLabel}
            </label>
            <input
              id="room-code"
              name="code"
              autoComplete="off"
              autoCapitalize="characters"
              inputMode="text"
              maxLength={4}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="ABCD"
              className={`${inputClass} text-center font-mono text-[30px] tracking-[0.3em]`}
            />
            <Button type="submit" variant="secondary">
              {t.home.join}
            </Button>
          </form>

          {error && (
            <p role="alert" className="text-center text-[17px] font-semibold text-[#ffb4b4]">
              {error}
            </p>
          )}

          <Link to="/instalar" className="mt-auto py-3 text-center text-[18px] underline underline-offset-4">
            {t.home.install}
          </Link>
        </>
      )}
    </Screen>
  );
}
