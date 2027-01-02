import { execFileSync } from "node:child_process";
import { expect, type Page, test } from "@playwright/test";
import { createTable } from "./createTable";

// This test temporarily blocks ALL calls in the local deployment.
test.skip(
  !!process.env.BASE_URL || !process.env.TEST_LOCAL_VOICE,
  "requires a dedicated local voice backend",
);
test.use({
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
});

const usage = (bytes: number) =>
  execFileSync("node", [
    "scripts/convex-local.mjs",
    "run",
    "devTools:simulateVoiceUsage",
    JSON.stringify({ bytes }),
  ]);

async function startGame(host: Page, guest: Page) {
  await host.goto("/");
  await host.getByLabel("Como você se chama?").fill("Teste Ana");
  await host.getByRole("button", { name: "Continuar" }).click();
  await createTable(host);
  await expect(host).toHaveURL(/\/sala\/[A-Z]{4}$/);
  await guest.goto(host.url());
  await guest.getByLabel("Como você se chama?").fill("Teste Beto");
  await guest.getByRole("button", { name: "Continuar" }).click();
  await guest.getByRole("button", { name: /Jogar com Teste Ana/ }).click();
  await host.getByRole("button", { name: "Completar com robôs" }).click();
  await host.getByRole("button", { name: "Começar partida" }).click();
}

test("two players can talk, mute and resume until the shared cap stops both calls", async ({ browser }) => {
  usage(0);
  const host = await browser.newPage();
  const guest = await browser.newPage();
  try {
    await guest.addInitScript(() => {
      const mic = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = (constraints) => {
        document.body.dataset.micRequested = "yes";
        return mic(constraints);
      };
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        if (this.srcObject instanceof MediaStream) {
          this.addEventListener("playing", () => {
            document.body.dataset.playing = "yes";
          });
        }
        return play.call(this);
      };
    });
    await startGame(host, guest);
    await host.getByLabel("Entrar na conversa da mesa").click();
    await expect(host.getByLabel("Silenciar microfone")).toBeVisible();
    await expect(guest.getByLabel("Ativar microfone")).toBeVisible({ timeout: 10000 });
    await expect(host.getByText(/Voz conectada/)).toBeVisible({ timeout: 10000 });
    await expect(guest.getByRole("alert")).toHaveCount(0);
    await expect(guest.locator("body")).toHaveAttribute("data-playing", "yes");
    await expect(guest.locator('[data-seat="0"] .ring-green-400')).toBeVisible();
    await expect(guest.locator("body")).not.toHaveAttribute("data-mic-requested");
    await guest.getByLabel("Ativar microfone").click();
    await expect(guest.getByLabel("Silenciar microfone")).toBeVisible();
    const speaker = host.locator('[data-seat="2"] .ring-green-400');
    await expect(speaker).toBeVisible({ timeout: 10000 });
    await guest.getByLabel("Silenciar microfone").click();
    await expect(guest.getByText(/Você continua ouvindo a mesa/)).toBeVisible();
    await expect(speaker).toBeHidden();
    await expect(guest.locator('[data-seat="0"] .ring-green-400')).toBeVisible();
    await guest.getByLabel("Ativar microfone").click();
    await expect(speaker).toBeVisible();
    usage(950e9);
    for (const page of [host, guest]) {
      await expect(page.getByText(/Limite mensal de voz/)).toBeVisible();
      await page.getByLabel("Fechar aviso de voz").click();
      await page.getByLabel("Entrar na conversa da mesa").click();
      await expect(page.getByText(/Limite mensal de voz/)).toBeVisible();
      await expect(page.getByRole("region", { name: "Sua mão" })).toBeVisible();
    }
  } finally {
    await host.close();
    await guest.close();
    usage(0);
  }
});

test("a listener can unblock playback without mic access and opt out", async ({ browser }) => {
  const host = await browser.newPage();
  const guest = await browser.newPage();
  try {
    await host.addInitScript(() => {
      const play = HTMLMediaElement.prototype.play;
      const attempted = new WeakSet<HTMLMediaElement>();
      HTMLMediaElement.prototype.play = function () {
        if (this.srcObject instanceof MediaStream && !attempted.has(this)) {
          attempted.add(this);
          document.body.dataset.blocked = "yes";
          return Promise.reject(new DOMException("Playback blocked", "NotAllowedError"));
        }
        if (this.srcObject instanceof MediaStream) delete document.body.dataset.blocked;
        return play.call(this);
      };
      navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException("Microphone denied", "NotAllowedError");
      };
    });
    await startGame(host, guest);
    await guest.getByLabel("Entrar na conversa da mesa").click();
    const unlock = host.getByRole("button", { name: "Ativar som" });
    await expect(host.getByRole("dialog", { name: "Ouvir a conversa?" })).toBeVisible({ timeout: 10000 });
    await unlock.click();
    await expect(host.locator("body")).not.toHaveAttribute("data-blocked");
    await expect(unlock).toBeHidden();
    await expect(host.locator('[data-seat="2"] .ring-green-400')).toBeVisible();
    // Auto listeners disconnect when the last speaker leaves, and can listen again.
    await guest.getByRole("button", { name: "Menu", exact: true }).click();
    await guest.getByRole("button", { name: "Sair da conversa" }).click();
    await guest.getByRole("button", { name: "Fechar", exact: true }).click();
    await expect(host.getByLabel("Entrar na conversa da mesa")).toBeVisible();
    await guest.getByLabel("Entrar na conversa da mesa").click();
    await expect(host.locator("body")).toHaveAttribute("data-blocked", "yes", { timeout: 10000 });
    await host.getByRole("button", { name: "Menu", exact: true }).click();
    await host.getByRole("button", { name: "Fechar", exact: true }).click();
    await expect(host.locator("body")).not.toHaveAttribute("data-blocked");
    await expect(unlock).toBeHidden();
    await expect(host.locator('[data-seat="2"] .ring-green-400')).toBeVisible();
    await host.getByLabel("Ativar microfone").click();
    await expect(host.getByText(/Permita o acesso ao microfone/)).toBeVisible();
    await expect(host.getByLabel("Ativar microfone")).toBeVisible();
    await host.getByRole("button", { name: "Menu", exact: true }).click();
    await host.getByRole("button", { name: "Sair da conversa" }).click();
    await host.getByRole("button", { name: "Fechar", exact: true }).click();
    await expect(guest.getByText(/Aguardando alguém/)).toBeVisible();
    await expect(host.getByLabel("Entrar na conversa da mesa")).toBeVisible();
  } finally {
    await host.close();
    await guest.close();
  }
});

test("only the host can turn table voice off and back on", async ({ browser }) => {
  const viewport = { width: 360, height: 780 };
  const host = await browser.newPage({ viewport, isMobile: true, hasTouch: true });
  const guest = await browser.newPage({ viewport, isMobile: true, hasTouch: true });
  try {
    await startGame(host, guest);
    await guest.getByLabel("Entrar na conversa da mesa").click();
    await expect(host.locator('[data-seat="2"] .ring-green-400')).toBeVisible({ timeout: 10000 });
    for (const page of [guest, host]) {
      await page.getByRole("button", { name: "Menu", exact: true }).click();
    }
    const setting = host.getByRole("switch", { name: /Voz da mesa/ });
    await expect(guest.getByRole("switch", { name: /Voz da mesa/ })).toHaveCount(0);
    await expect(setting).toBeChecked();
    await setting.click();
    await expect(setting).not.toBeChecked();
    await expect(guest.getByText("Voz desativada pelo anfitrião")).toBeVisible();
    for (const page of [guest, host]) {
      await page.getByRole("button", { name: "Fechar", exact: true }).click();
      await expect(page.getByLabel("Voz desativada pelo anfitrião")).toBeDisabled();
    }
    await host.reload();
    await host.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(setting).not.toBeChecked();
    await setting.click();
    await expect(setting).toBeChecked();
    await host.getByRole("button", { name: "Fechar", exact: true }).click();
    await expect(guest.getByLabel("Entrar na conversa da mesa")).toBeEnabled();
    await host.getByLabel("Entrar na conversa da mesa").click();
    await expect(guest.locator('[data-seat="0"] .ring-green-400')).toBeVisible({ timeout: 10000 });
  } finally {
    await host.close();
    await guest.close();
  }
});

test("declining playback keeps the listener out without requesting the microphone", async ({ browser }) => {
  const host = await browser.newPage();
  const guest = await browser.newPage();
  try {
    await guest.addInitScript(() => {
      HTMLMediaElement.prototype.play = async function () {
        if (this.srcObject instanceof MediaStream) {
          const count = Number(document.body.dataset.attempts || "0");
          document.body.dataset.attempts = String(count + 1);
          throw new DOMException("Playback blocked", "NotAllowedError");
        }
      };
      navigator.mediaDevices.getUserMedia = async () => {
        document.body.dataset.micRequested = "yes";
        throw new DOMException("Microphone denied", "NotAllowedError");
      };
    });
    await startGame(host, guest);
    await host.getByLabel("Entrar na conversa da mesa").click();
    await guest.getByRole("button", { name: "Agora não" }).click({ timeout: 10000 });
    await expect(guest.getByLabel("Entrar na conversa da mesa")).toBeVisible();
    await expect(guest.locator("body")).not.toHaveAttribute("data-mic-requested");
    await expect(guest.locator("body")).toHaveAttribute("data-attempts", "1");
    await expect(host.getByText(/Aguardando alguém/)).toBeVisible();
  } finally {
    await host.close();
    await guest.close();
  }
});
