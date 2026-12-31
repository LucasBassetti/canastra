import { useMutation } from "convex/react";
import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../../../convex/_generated/api";
import { t } from "../../i18n/pt-BR";
import { errorMessage } from "../../lib/errors";
import { parseRoomCode } from "../../lib/roomCode";
import { getSavedName, getToken, saveName } from "../../lib/session";
import { Button } from "../../ui/Button";
import { HomeNameView, HomeView } from "./HomeView";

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

  const create = async (isPrivate: boolean) => {
    setBusy(true);
    try {
      // Make sure the server knows this device first: right after the app opens, the automatic
      // re-registration (useEnsurePlayer) may not have finished yet. Upserting is idempotent.
      const saved = getSavedName();
      if (saved) await upsertPlayer({ token: getToken(), name: saved });
      const roomCode = await createRoom({ token: getToken(), private: isPrivate });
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

  if (editingName) {
    return (
      <HomeNameView
        // Changing the name (not the first visit) can go back without saving.
        onCancel={name ? () => setEditingName(false) : undefined}
        form={
          <NameForm
            onDone={(n) => {
              setName(n);
              setEditingName(false);
            }}
          />
        }
      />
    );
  }
  return (
    <HomeView
      name={name}
      code={code}
      setCode={setCode}
      onJoin={join}
      onCreate={(isPrivate) => void create(isPrivate)}
      onOpenTables={() => navigate("/mesas")}
      onChangeName={() => setEditingName(true)}
      onPasteLink={() =>
        void navigator.clipboard
          .readText()
          .then((text) => {
            const pasted = parseRoomCode(text);
            if (pasted) navigate(`/sala/${pasted}`);
            else setError(t.menu.badLink);
          })
          .catch(() => setError(t.menu.pasteBelow))
      }
      busy={busy}
      error={error}
    />
  );
}
