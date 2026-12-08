import { execSync } from "node:child_process";
import { expect, test } from "@playwright/test";

// Needs the dev-only crowdTable tool, so it never runs against a deployed site.
test.skip(!!process.env.BASE_URL, "dev deployment only");
test.setTimeout(90_000);

const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

test("the partner sees melds while they are being laid down", async ({ browser }) => {
  const hostCtx = await browser.newContext(phone);
  const host = await hostCtx.newPage();
  await host.goto("/");
  await host.getByLabel("Como você se chama?").fill("Teste Ana");
  await host.getByRole("button", { name: "Continuar" }).click();
  await host.getByRole("button", { name: "Criar mesa" }).click();
  await expect(host).toHaveURL(/\/sala\/[A-Z]{4}$/);
  const roomUrl = host.url();

  const partnerCtx = await browser.newContext(phone);
  const partner = await partnerCtx.newPage();
  await partner.goto(roomUrl);
  await partner.getByLabel("Como você se chama?").fill("Teste Beto");
  await partner.getByRole("button", { name: "Continuar" }).click();
  await partner.getByRole("button", { name: /Jogar com Teste Ana/ }).click();

  await host.getByRole("button", { name: "Completar com robôs" }).click();
  await host.getByRole("button", { name: "Começar partida" }).click();
  await expect(host).toHaveURL(/\/jogo\//);
  await expect(partner).toHaveURL(/\/jogo\//);
  const gameId = host.url().split("/jogo/")[1];

  // Known crowded hand, host to play.
  execSync(`node scripts/convex-local.mjs run devTools:crowdTable '{"gameId":"${gameId}","seat":0}'`);
  await host.getByRole("button", { name: /Comprar do monte/ }).click();
  await expect(host.getByText("Comprou")).toBeVisible();
  await host
    .getByRole("button", { name: /Selecionar jogo de/ })
    .first()
    .click();
  await host.getByRole("button", { name: /novo jogo/i }).click();

  await expect(partner.getByText("Teste Ana está baixando jogos…")).toBeVisible({ timeout: 10_000 });
  await partner.screenshot({ path: ".context/screenshots/draft-partner-view.png" });

  await host.getByRole("button", { name: "Desfazer" }).click();
  await expect(partner.getByText("Teste Ana está baixando jogos…")).toBeHidden({ timeout: 10_000 });

  await hostCtx.close();
  await partnerCtx.close();
});
