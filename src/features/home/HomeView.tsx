import { type FormEvent, type ReactNode, useState } from "react";
import { Link } from "react-router";
import { t } from "../../i18n/pt-BR";
import { isStandalone } from "../../lib/installPrompt";
import { useTableNotices } from "../../lib/push";
import { parseRoomCode } from "../../lib/roomCode";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Screen } from "../../ui/Screen";

export type HomeProps = {
  name: string;
  code: string;
  setCode: (code: string) => void;
  onJoin: (e: FormEvent) => void;
  onCreate: (isPrivate: boolean) => void;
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

/** Turns new-table notices on (the device asks for permission) or off. */
function TableNotices() {
  const notices = useTableNotices();
  const [busy, setBusy] = useState(false);
  if (notices.state === "unsupported" || notices.state === "loading") return null;
  // How to undo a refusal, in the installed app (in the browser the install link takes the room).
  if (notices.state === "denied")
    return !isStandalone() ? null : (
      <p className="py-2 text-center text-[15px] text-balance text-white/70">{t.home.noticesBlocked}</p>
    );
  const on = notices.state === "on";
  const toggle = () => {
    setBusy(true);
    void (on ? notices.turnOff() : notices.turnOn()).catch(() => {}).finally(() => setBusy(false));
  };
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={toggle}
      disabled={busy}
      className="flex min-h-[44px] items-center gap-2 rounded-full px-4 text-[16px] font-semibold text-white/90 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.22)] transition-[scale] duration-150 active:scale-[0.96] disabled:opacity-60"
    >
      <svg
        aria-hidden="true"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill={on ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={on ? "text-turn" : ""}
      >
        <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
      {on ? t.home.noticesOn : t.home.noticesOff}
    </button>
  );
}

function InstallLink() {
  if (isStandalone()) return null;
  return (
    <Link
      to="/instalar"
      className="flex min-h-[44px] items-center justify-center gap-2 text-[16px] text-white/75 underline underline-offset-4"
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

/** Open or closed is asked before the table exists, so nobody is notified by mistake. */
function CreateTableSheet({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (isPrivate: boolean) => void;
}) {
  return (
    <Dialog sheet open={open} onClose={onClose} labelledBy="create-title" closeLabel={t.home.closeCreate}>
      <h2 id="create-title" className="text-[24px] leading-tight font-extrabold">
        {t.home.createRoom}
      </h2>
      <div className="mt-6 flex flex-col gap-2.5">
        <TableChoice
          title={t.tables.openTable}
          hint={t.tables.openTableHint}
          onPick={() => onPick(false)}
          icon={
            <>
              <circle cx="9" cy="8" r="3.2" />
              <circle cx="16.5" cy="9" r="2.6" />
              <path d="M3 20a6 6 0 0 1 12 0M14.6 14.9A5 5 0 0 1 21.5 19" />
            </>
          }
        />
        <TableChoice
          title={t.tables.closedTable}
          hint={t.tables.closedTableHint}
          onPick={() => onPick(true)}
          icon={
            <>
              <rect x="5" y="11" width="14" height="9.5" rx="2.5" />
              <path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
            </>
          }
        />
      </div>
    </Dialog>
  );
}

function TableChoice({
  title,
  hint,
  icon,
  onPick,
}: {
  title: string;
  hint: string;
  icon: ReactNode;
  onPick: () => void;
}) {
  const stroke = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  } as const;
  return (
    <button
      type="button"
      onClick={onPick}
      className="flex min-h-[84px] w-full items-center gap-3.5 rounded-[20px] bg-white/8 py-3 pr-3.5 pl-4 text-left transition-[scale,background-color] duration-150 active:scale-[0.96] active:bg-white/12"
    >
      <span className="grid size-[48px] shrink-0 place-items-center rounded-full bg-white/8">
        <svg aria-hidden="true" width="25" height="25" {...stroke}>
          {icon}
        </svg>
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[20px] leading-tight font-bold">{title}</span>
        <span className="text-[16px] leading-snug text-white/80">{hint}</span>
      </span>
      <svg aria-hidden="true" width="22" height="22" className="shrink-0 text-white/50" {...stroke}>
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  );
}

/** Home: a welcome line and the room code field big first, then "ou" and the other two ways in. */
export function HomeView(p: HomeProps) {
  const [creating, setCreating] = useState(false);
  return (
    <Screen dense>
      <header className="flex flex-col items-center gap-1.5 text-center">
        <img src="/icon.svg" alt="" className="size-12 rounded-[14px] shadow-[0_8px_24px_rgb(0_0_0/0.35)]" />
        <h1 className="text-[30px] leading-none font-extrabold">{t.home.hello(p.name)}</h1>
        <button
          type="button"
          onClick={p.onChangeName}
          className="min-h-[36px] text-[16px] text-white/75 underline underline-offset-4"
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
        <Button variant="secondary" onClick={() => setCreating(true)} disabled={p.busy}>
          {t.home.createRoom}
        </Button>
        <Button variant="secondary" onClick={p.onOpenTables}>
          {t.home.seeOpenTables}
        </Button>
      </div>
      <div className="mt-auto flex flex-col items-center">
        <TableNotices />
        <InstallLink />
      </div>
      <CreateTableSheet
        open={creating}
        onClose={() => setCreating(false)}
        onPick={(isPrivate) => {
          setCreating(false);
          p.onCreate(isPrivate);
        }}
      />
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
