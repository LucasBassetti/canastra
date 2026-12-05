import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { t } from "../../i18n/pt-BR";
import {
  canPromptInstall,
  isIOS,
  isStandalone,
  onInstallAvailabilityChange,
  promptInstall,
} from "../../lib/installPrompt";
import { Button } from "../../ui/Button";
import { Screen } from "../../ui/Screen";

export function InstallScreen() {
  const navigate = useNavigate();
  const [canPrompt, setCanPrompt] = useState(canPromptInstall());
  const [installed, setInstalled] = useState(isStandalone());

  useEffect(() => onInstallAvailabilityChange(() => setCanPrompt(canPromptInstall())), []);

  const steps = isIOS() ? t.install.iosSteps : t.install.androidSteps;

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
      ) : (
        <ol className="flex flex-col gap-3">
          {steps.map((step, i) => (
            <li key={step} className="flex items-start gap-3 rounded-2xl bg-felt-950/50 p-4 text-[19px]">
              <span
                aria-hidden="true"
                className="grid size-9 shrink-0 place-items-center rounded-full bg-turn text-[18px] font-extrabold text-ink-black"
              >
                {i + 1}
              </span>
              <span className="pt-1">{step}</span>
            </li>
          ))}
        </ol>
      )}

      <Button variant="secondary" className="mt-auto" onClick={() => navigate("/")}>
        {t.install.back}
      </Button>
    </Screen>
  );
}
