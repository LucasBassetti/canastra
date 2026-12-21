import type { FormEvent, ReactNode } from "react";
import { Link } from "react-router";
import { t } from "../../i18n/pt-BR";
import { isStandalone } from "../../lib/installPrompt";
import { parseRoomCode } from "../../lib/roomCode";
import { Button } from "../../ui/Button";
import { Screen } from "../../ui/Screen";

export type HomeProps = {
  name: string;
  code: string;
  setCode: (code: string) => void;
  onJoin: (e: FormEvent) => void;
  onCreate: () => void;
  onOpenTables: () => void;
  onChangeName: () => void;
  onPasteLink: () => void;
  busy: boolean;
  error: string | null;
};

const cleanCode = (value: string) =>
  parseRoomCode(value) ??
  value
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 4);

const codeInput =
  "min-h-[60px] w-full min-w-0 rounded-2xl border-2 border-white/40 bg-felt-950/60 px-3 text-center font-mono text-[30px] tracking-[0.35em] text-white uppercase placeholder:text-white/35 focus:border-turn focus:outline-none";

function CodeField({ p, id = "room-code" }: { p: HomeProps; id?: string }) {
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {t.home.codeLabel}
      </label>
      <input
        id={id}
        name="code"
        autoComplete="off"
        autoCapitalize="characters"
        inputMode="text"
        value={p.code}
        // Pasting the whole invite link (or the WhatsApp message) keeps just the code.
        onChange={(e) => p.setCode(cleanCode(e.target.value))}
        placeholder="ABCD"
        aria-describedby={`${id}-hint`}
        className={codeInput}
      />
    </>
  );
}

function PasteLink({ p }: { p: HomeProps }) {
  // In the home-screen app there's no address bar: paste the invite link instead.
  if (!isStandalone()) return null;
  return (
    <button
      type="button"
      onClick={p.onPasteLink}
      className="min-h-[44px] text-[17px] font-semibold text-white/85 underline underline-offset-4"
    >
      {t.menu.pasteRoomLink}
    </button>
  );
}

function ErrorLine({ p }: { p: HomeProps }) {
  if (!p.error) return null;
  return (
    <p role="alert" className="text-center text-[17px] font-semibold text-[#ffb4b4]">
      {p.error}
    </p>
  );
}

function InstallLink() {
  if (isStandalone()) return null;
  return (
    <Link
      to="/instalar"
      className="mt-auto flex min-h-[44px] items-center justify-center gap-2 text-[16px] text-white/75 underline underline-offset-4"
    >
      <svg
        aria-hidden="true"
        width="18"
        height="18"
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
  );
}

/** Home: a welcome line and the room code field big first, then "ou" and the other two ways in. */
export function HomeView(p: HomeProps) {
  return (
    <Screen dense>
      <header className="flex flex-col items-center gap-2 pt-2 text-center">
        <img src="/icon.svg" alt="" className="size-14 rounded-[16px] shadow-[0_8px_24px_rgb(0_0_0/0.35)]" />
        <h1 className="text-[30px] leading-none font-extrabold">{t.home.hello(p.name)}</h1>
        <button
          type="button"
          onClick={p.onChangeName}
          className="min-h-[40px] text-[16px] text-white/75 underline underline-offset-4"
        >
          {t.home.changeName}
        </button>
      </header>
      <form onSubmit={p.onJoin} className="flex flex-col gap-3" noValidate>
        <h2 className="text-center text-[22px] font-extrabold">{t.home.heroCode}</h2>
        <p id="room-code-hint" className="sr-only">
          {t.home.joinHint}
        </p>
        <CodeField p={p} />
        <Button type="submit">{t.home.joinTable}</Button>
        <PasteLink p={p} />
      </form>
      <ErrorLine p={p} />
      <div className="flex items-center gap-3 text-[16px] text-white/60" aria-hidden="true">
        <span className="h-px flex-1 bg-white/20" />
        {t.home.or}
        <span className="h-px flex-1 bg-white/20" />
      </div>
      <div className="flex flex-col gap-3">
        <Button variant="secondary" onClick={p.onCreate} disabled={p.busy}>
          {t.home.createRoom}
        </Button>
        <Button variant="secondary" onClick={p.onOpenTables}>
          {t.home.seeOpenTables}
        </Button>
      </div>
      <InstallLink />
    </Screen>
  );
}

/** First visit (or changing the name), in the same look: the welcome, then the name. */
export function HomeNameView({ form, onCancel }: { form: ReactNode; onCancel?: () => void }) {
  return (
    <Screen dense>
      <header className="flex flex-col items-center gap-2 pt-6 text-center">
        <img src="/icon.svg" alt="" className="size-16 rounded-[18px] shadow-[0_8px_24px_rgb(0_0_0/0.35)]" />
        <h1 className="text-[32px] leading-none font-extrabold">{t.home.title}</h1>
        <p className="max-w-[28ch] text-[18px] text-balance text-white/80">{t.home.subtitle}</p>
      </header>
      <div className="pt-2">{form}</div>
      {onCancel && (
        <Button variant="ghost" onClick={onCancel}>
          {t.actions.cancel}
        </Button>
      )}
      <InstallLink />
    </Screen>
  );
}
