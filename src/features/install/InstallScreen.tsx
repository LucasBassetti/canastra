import { type ReactNode, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { t } from "../../i18n/pt-BR";
import {
  canPromptInstall,
  isIOS,
  isIOSOtherBrowser,
  isStandalone,
  onInstallAvailabilityChange,
  promptInstall,
} from "../../lib/installPrompt";
import { Button } from "../../ui/Button";
import { Screen } from "../../ui/Screen";

type StepIcon = "dots" | "dotsVertical" | "share" | "add";

export function InstallScreen() {
  const navigate = useNavigate();
  const [canPrompt, setCanPrompt] = useState(canPromptInstall());
  const [installed, setInstalled] = useState(isStandalone());
  const [copied, setCopied] = useState(false);

  useEffect(() => onInstallAvailabilityChange(() => setCanPrompt(canPromptInstall())), []);

  const ios = isIOS();
  const steps: ReadonlyArray<{ text: string; icon?: StepIcon }> = ios
    ? t.install.iosSteps
    : t.install.androidSteps;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Screen>
      <h1 className="pt-2 text-center text-[30px] font-extrabold">{t.install.title}</h1>
      <p className="text-center text-[19px] text-white/85">{t.install.intro}</p>

      {installed ? (
        <p role="status" className="rounded-2xl bg-felt-950/60 p-4 text-center text-[20px] font-bold">
          {t.install.installed}
        </p>
      ) : canPrompt ? (
        <Button onClick={() => void promptInstall().then((ok) => ok && setInstalled(true))}>
          {t.install.androidButton}
        </Button>
      ) : ios && isIOSOtherBrowser() ? (
        // Chrome or an in-app browser: send them to Safari first.
        <div className="flex flex-col gap-3 rounded-2xl bg-felt-950/50 p-4">
          <p className="text-[19px] font-semibold">{t.install.openInSafari}</p>
          <Button onClick={() => void copyLink()}>
            {copied ? t.install.linkCopied : t.install.copyLink}
          </Button>
        </div>
      ) : (
        <>
          <ol className="flex flex-col gap-3">
            {steps.map((step, i) => (
              <li
                key={step.text}
                className="flex items-center gap-3 rounded-2xl bg-felt-950/50 p-4 text-[19px]"
              >
                <span
                  aria-hidden="true"
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-turn text-[18px] font-extrabold text-ink-black"
                >
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">{step.text}</span>
                {step.icon && <StepGlyph icon={step.icon} />}
              </li>
            ))}
          </ol>
          {ios && (
            <ul className="flex flex-col gap-1.5 px-1 text-[16px] text-white/70">
              {t.install.iosTips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          )}
        </>
      )}

      <Button variant="secondary" className="mt-auto" onClick={() => navigate("/")}>
        {t.install.back}
      </Button>
    </Screen>
  );
}

/** What the button looks like on the phone, so the step can be matched by sight. */
function StepGlyph({ icon }: { icon: StepIcon }) {
  const paths: Record<StepIcon, ReactNode> = {
    dots: (
      <>
        <circle cx="6" cy="12" r="1.8" fill="currentColor" stroke="none" />
        <circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none" />
        <circle cx="18" cy="12" r="1.8" fill="currentColor" stroke="none" />
      </>
    ),
    dotsVertical: (
      <>
        <circle cx="12" cy="6" r="1.8" fill="currentColor" stroke="none" />
        <circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none" />
        <circle cx="12" cy="18" r="1.8" fill="currentColor" stroke="none" />
      </>
    ),
    share: <path d="M12 3v12M8 7l4-4 4 4M7 11H5v10h14V11h-2" />,
    add: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="4" />
        <path d="M12 8v8M8 12h8" />
      </>
    ),
  };
  return (
    <span
      aria-hidden="true"
      className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-[#0a7aff] shadow-[0_1px_3px_rgb(0_0_0/0.3)]"
    >
      <svg
        aria-hidden="true"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {paths[icon]}
      </svg>
    </span>
  );
}
