import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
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

test("two players can talk, mute and resume until the shared cap stops both calls", async ({ browser }) => {
  usage(0);
  const host = await browser.newPage();
  const guest = await browser.newPage();
  try {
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

    for (const page of [host, guest]) {
      await page.getByLabel("Entrar na conversa da mesa").click();
      await expect(page.getByLabel("Silenciar microfone")).toBeVisible();
    }
    const speaker = host.locator('[data-seat="2"] .ring-green-400');
    await expect(speaker).toBeVisible({ timeout: 10000 });
    await guest.getByLabel("Silenciar microfone").click();
    await expect(speaker).toBeHidden();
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
