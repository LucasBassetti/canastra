import { expect, test } from "@playwright/test";
import { createTable } from "./createTable";

// Creates players, rooms and games: local backend only, never against the deployed site.
test.skip(!!process.env.BASE_URL, "creates data; local backend only");

// Runs against the Convex dev deployment in .env.local.
test.setTimeout(90_000);

const shot = (name: string) => `.context/screenshots/${name}.png`;

for (const vp of [
  { name: "390", width: 390, height: 844 },
  { name: "360", width: 360, height: 780 },
]) {
  test(`create a table with bots and play a turn (${vp.name}px)`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.goto("/");

    await page.getByLabel("Como você se chama?").fill("Teste Solo");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.screenshot({ path: shot(`${vp.name}-1-home`) });

    await createTable(page);
    await expect(page).toHaveURL(/\/sala\/[A-Z]{4}$/);
    await expect(page.getByRole("button", { name: "Completar com robôs" })).toBeVisible();
    await page.screenshot({ path: shot(`${vp.name}-2-room`) });
    await page.getByRole("button", { name: "Completar com robôs" }).click();
    await page.getByRole("button", { name: "Começar partida" }).click();

    await expect(page).toHaveURL(/\/jogo\//);
    await expect(page.getByRole("button", { name: /Voz disponível com pelo menos dois/ })).toBeDisabled();
    // Bots play first (seat 1 starts); wait for our turn.
    const stock = page.getByRole("button", { name: /Comprar do monte/ });
    await expect(stock).toBeEnabled({ timeout: 40_000 });
    await page.screenshot({ path: shot(`${vp.name}-3-your-turn`) });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);

    await stock.click();
    await expect(page.getByText("Toque ou segure e deslize pra escolher")).toBeVisible();
    // The card just drawn is called out.
    await expect(page.getByText("Comprou", { exact: false }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /, nova$/ })).toHaveCount(1);
    await page.getByRole("region", { name: "Sua mão" }).getByRole("button").first().click();
    await page.screenshot({ path: shot(`${vp.name}-4-selected`) });
    await page.getByRole("button", { name: /Descartar .* no lixo/ }).click();
    await expect(page.getByText(/Vez de/).first()).toBeVisible();
    await page.screenshot({ path: shot(`${vp.name}-5-after-discard`) });
    await context.close();
  });
}
