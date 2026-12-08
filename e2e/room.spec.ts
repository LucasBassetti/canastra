import { expect, test } from "@playwright/test";

// Creates players, rooms and games: local backend only, never against the deployed site.
test.skip(!!process.env.BASE_URL, "creates data; local backend only");

// Runs against the Convex dev deployment in .env.local.
test.setTimeout(60_000);

const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };

test("a guest chooses to play against the host", async ({ browser }) => {
  const hostCtx = await browser.newContext(phone);
  const host = await hostCtx.newPage();
  await host.goto("/");
  await host.getByLabel("Como você se chama?").fill("Teste Ana");
  await host.getByRole("button", { name: "Continuar" }).click();
  await host.screenshot({ path: ".context/screenshots/home-390.png" });
  await host.getByRole("button", { name: "Criar mesa" }).click();
  await expect(host).toHaveURL(/\/sala\/[A-Z]{4}$/);
  await host.getByRole("button", { name: "Completar com robôs" }).click();
  await expect(host.getByText("4 de 4 lugares ocupados")).toBeVisible();
  const url = host.url();

  const guestCtx = await browser.newContext(phone);
  const guest = await guestCtx.newPage();
  await guest.goto(url);
  await guest.getByLabel("Como você se chama?").fill("Teste Beto");
  await guest.getByRole("button", { name: "Continuar" }).click();
  await expect(guest.getByRole("heading", { name: "Teste Ana te chamou pra jogar" })).toBeVisible();
  await guest.screenshot({ path: ".context/screenshots/choose-side-390.png" });
  await guest.getByRole("button", { name: /Jogar contra Teste Ana/ }).click();

  // The guest replaced a bot on the rival team; the host still sees a full table.
  await expect(guest.getByText(/Esperando Teste Ana começar/)).toBeVisible();
  await expect(host.getByText("Teste Beto")).toBeVisible();
  await expect(host.getByText("4 de 4 lugares ocupados")).toBeVisible();
  await host.screenshot({ path: ".context/screenshots/lobby-host-390.png" });
  await guest.screenshot({ path: ".context/screenshots/lobby-guest-390.png" });

  await hostCtx.close();
  await guestCtx.close();
});

test("the lobby never scrolls sideways", async ({ browser }) => {
  for (const width of [360, 390]) {
    const page = await browser.newPage({ ...phone, viewport: { width, height: 780 } });
    await page.goto("/");
    await page.getByLabel("Como você se chama?").fill("Teste Ana");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("button", { name: "Criar mesa" }).click();
    await expect(page.getByRole("button", { name: "Completar com robôs" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    await page.screenshot({ path: `.context/screenshots/lobby-empty-${width}.png` });
    await page.close();
  }
});

test("someone joins a game in progress in a bot's seat", async ({ browser }) => {
  const hostCtx = await browser.newContext(phone);
  const host = await hostCtx.newPage();
  await host.goto("/");
  await host.getByLabel("Como você se chama?").fill("Teste Ana");
  await host.getByRole("button", { name: "Continuar" }).click();
  await host.getByRole("button", { name: "Criar mesa" }).click();
  await expect(host).toHaveURL(/\/sala\/[A-Z]{4}$/);
  const url = host.url();
  await host.getByRole("button", { name: "Completar com robôs" }).click();
  await host.getByRole("button", { name: "Começar partida" }).click();
  await expect(host).toHaveURL(/\/jogo\//);

  const guestCtx = await browser.newContext(phone);
  const guest = await guestCtx.newPage();
  await guest.goto(url);
  await guest.getByLabel("Como você se chama?").fill("Teste Beto");
  await guest.getByRole("button", { name: "Continuar" }).click();
  await expect(guest.getByText(/A partida já começou/)).toBeVisible();
  await guest.screenshot({ path: ".context/screenshots/join-in-progress-390.png" });
  await guest.getByRole("button", { name: /Jogar com Teste Ana/ }).click();

  // The guest lands at the table in the partner seat; the host sees them there.
  await expect(guest).toHaveURL(/\/jogo\//);
  await expect(guest.getByRole("region", { name: "Sua mão" })).toBeVisible();
  await expect(host.locator("section[aria-labelledby='team-us']").getByText("Teste Beto")).toBeVisible();

  // The menu offers a reload and a way to open another table from a pasted link.
  await guest.getByRole("button", { name: "Menu" }).click();
  await expect(guest.getByRole("button", { name: "Recarregar a página" })).toBeVisible();
  await guest.getByLabel("Link ou código da sala").fill(`Entre por este link: ${url}`);
  await guest.screenshot({ path: ".context/screenshots/menu-390.png" });
  await guest.getByRole("button", { name: "Abrir" }).click();
  await expect(guest).toHaveURL(/\/(sala|jogo)\//);

  await hostCtx.close();
  await guestCtx.close();
});

test("a device with a saved name the server doesn't know registers itself again", async ({ browser }) => {
  const ctx = await browser.newContext(phone);
  // As after a backend move: the phone remembers a name and a token, the server has neither.
  await ctx.addInitScript(() => {
    localStorage.setItem("canastra.name", "Teste Nete");
    localStorage.setItem("canastra.token", `stale-${Math.random().toString(36).slice(2)}-0000000000`);
  });
  const page = await ctx.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "Criar mesa" }).click();
  await expect(page).toHaveURL(/\/sala\/[A-Z]{4}$/);
  await expect(page.getByText("Você")).toBeVisible();
  await ctx.close();
});
