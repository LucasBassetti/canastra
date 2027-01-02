import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router";
import { t } from "../../i18n/pt-BR";
import { parseRoomCode } from "../../lib/roomCode";

/**
 * Opens another table from a pasted invite link. Inside the home-screen app there's no address
 * bar, so this is the way to follow a link someone sent on WhatsApp.
 */
export function JoinRoomByLink({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const go = (value: string) => {
    const code = parseRoomCode(value);
    if (!code) return setError(t.menu.badLink);
    onDone();
    navigate(`/sala/${code}`);
  };

  const paste = async () => {
    try {
      go(await navigator.clipboard.readText());
    } catch {
      // The input still supports long-press paste if clipboard access is denied.
      setError(t.menu.pasteBelow);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) go(text);
    else void paste();
  };

  return (
    <form onSubmit={submit} className="mb-2 flex flex-col gap-2" noValidate>
      <label htmlFor="room-link" className="sr-only">
        {t.menu.linkLabel}
      </label>
      <div className="flex items-center gap-1 rounded-xl border border-white/15 bg-felt-950/70 p-1 focus-within:border-turn">
        <input
          id="room-link"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          placeholder={t.menu.linkPlaceholder}
          autoComplete="off"
          autoCapitalize="off"
          className="min-h-[44px] min-w-0 flex-1 rounded-lg bg-transparent px-2 text-[16px] text-white placeholder:text-white/60 focus-visible:outline-none"
        />
        <button
          type="submit"
          className="min-h-[44px] shrink-0 rounded-lg bg-white/10 px-3 text-[16px] font-semibold text-turn hover:bg-white/15 active:bg-white/20"
        >
          {text.trim() ? t.menu.open : t.menu.pasteLink}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-center text-[15px] font-semibold text-[#ffb4b4]">
          {error}
        </p>
      )}
    </form>
  );
}
