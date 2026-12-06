import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router";
import { t } from "../../i18n/pt-BR";
import { parseRoomCode } from "../../lib/roomCode";
import { Button } from "../../ui/Button";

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
      // No clipboard access: the field below still works with a long-press paste.
      setError(t.menu.pasteBelow);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    go(text);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 rounded-2xl bg-felt-950/50 p-3" noValidate>
      <Button type="button" variant="secondary" onClick={() => void paste()}>
        {t.menu.pasteLink}
      </Button>
      <label htmlFor="room-link" className="sr-only">
        {t.menu.linkLabel}
      </label>
      <div className="flex gap-2">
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
          className="min-h-[52px] min-w-0 flex-1 rounded-xl border-2 border-white/25 bg-felt-950/70 px-3 text-[17px] text-white placeholder:text-white/45"
        />
        <Button type="submit" variant="secondary" block={false} className="shrink-0 px-4">
          {t.menu.open}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-center text-[15px] font-semibold text-[#ffb4b4]">
          {error}
        </p>
      )}
    </form>
  );
}
