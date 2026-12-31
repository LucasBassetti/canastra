type SwitchRowProps = {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
};

/** A setting that is on or off: the whole row toggles it. */
export function SwitchRow({ label, hint, checked, onChange }: SwitchRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-[56px] w-full items-center gap-3 rounded-2xl bg-felt-950/45 px-4 py-2 text-left shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]"
    >
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="text-[17px] font-bold">{label}</span>
        <span className="text-[14px] text-white/70">{hint}</span>
      </span>
      <span
        aria-hidden="true"
        className={`relative h-8 w-14 shrink-0 rounded-full transition-[background-color] duration-150 ${
          checked ? "bg-turn" : "bg-white/20"
        }`}
      >
        <span
          className={`absolute top-1 size-6 rounded-full bg-white shadow transition-[translate] duration-150 ${
            checked ? "translate-x-7" : "translate-x-1"
          }`}
        />
      </span>
    </button>
  );
}
