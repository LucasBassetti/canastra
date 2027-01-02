import { expect, test } from "@playwright/test";
import { createTable } from "./createTable";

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
  await createTable(host);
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
    await createTable(page);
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
  await createTable(host);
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
  await expect(host.locator("[data-arrived]")).toHaveCount(0);
  await guest.getByRole("button", { name: /Jogar com Teste Ana/ }).click();
  // On the host's table the robot turns into the guest's initial, marked for a moment.
  const arrived = host.locator("section[aria-labelledby='team-us'] [data-arrived]");
  await expect(arrived).toBeVisible();
  await expect(host.locator("[data-arrived]")).toHaveCount(0);

  // The guest lands at the table in the partner seat; the host sees them there.
  await expect(guest).toHaveURL(/\/jogo\//);
  await expect(guest.getByRole("region", { name: "Sua mão" })).toBeVisible();
  await expect(host.locator("section[aria-labelledby='team-us']").getByText("Teste Beto")).toBeVisible();

  // The menu shows the table's code, offers a reload and a way to open another table.
  await guest.getByRole("button", { name: "Menu" }).click();
  const code = url.slice(-4);
  await expect(guest.getByRole("dialog").getByText(code, { exact: true })).toBeVisible();
  await guest.screenshot({ path: ".context/screenshots/menu-x-390.png" });
  // The ✕ in the corner closes it, and so does a tap outside.
  await guest.getByRole("button", { name: "Fechar" }).click();
  await expect(guest.getByRole("dialog")).toBeHidden();
  await guest.getByRole("button", { name: "Menu" }).click();
  await expect(guest.getByRole("dialog")).toBeVisible();
  await guest.touchscreen.tap(6, 6);
  await expect(guest.getByRole("dialog")).toBeHidden();
  // The automatic zoom starts off, and the device remembers it once turned on.
  await guest.getByRole("button", { name: "Menu" }).click();
  const autoZoom = guest.getByRole("switch", { name: /Zoom automático/ });
  await expect(autoZoom).toHaveAttribute("aria-checked", "false");
  await autoZoom.click();
  await expect(autoZoom).toHaveAttribute("aria-checked", "true");
  await guest.screenshot({ path: ".context/screenshots/menu-zoom-390.png", animations: "disabled" });
  await guest.reload();
  await guest.getByRole("button", { name: "Menu" }).click();
  await expect(autoZoom).toHaveAttribute("aria-checked", "true");
  await expect(guest.getByRole("button", { name: "Recarregar a página" })).toBeVisible();
  await expect(guest.getByLabel("Link ou código da sala")).toBeHidden();
  await guest.getByRole("button", { name: "Entrar em outra mesa" }).click();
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
  await createTable(page);
  await expect(page).toHaveURL(/\/sala\/[A-Z]{4}$/);
  await expect(page.getByText("Você")).toBeVisible();
  await ctx.close();
});

test("people change seats, and the host arranges and removes them", async ({ browser }) => {
  const hostCtx = await browser.newContext(phone);
  const host = await hostCtx.newPage();
  await host.goto("/");
  await host.getByLabel("Como você se chama?").fill("Teste Ana");
  await host.getByRole("button", { name: "Continuar" }).click();
  await createTable(host);
  await expect(host).toHaveURL(/\/sala\/[A-Z]{4}$/);

  const guestCtx = await browser.newContext(phone);
  const guest = await guestCtx.newPage();
  await guest.goto(host.url());
  await guest.getByLabel("Como você se chama?").fill("Teste Beto");
  await guest.getByRole("button", { name: "Continuar" }).click();
  await guest.getByRole("button", { name: /Jogar com Teste Ana/ }).click();
  const us = (page: typeof host) => page.getByRole("region", { name: "Nós" });
  const them = (page: typeof host) => page.getByRole("region", { name: "Eles" });
  await expect(us(host).getByText("Teste Beto")).toBeVisible();

  // The guest moves to the rival team on their own.
  await guest.getByRole("button", { name: "Mudar de lugar" }).click();
  await expect(guest.getByText("Toque em Mover pra cá no lugar que você quer")).toBeVisible();
  await guest.screenshot({ path: ".context/screenshots/lobby-moving-self-390.png" });
  await them(guest).getByRole("button", { name: "Mover Você pra este lugar" }).first().click();
  await expect(them(host).getByText("Teste Beto")).toBeVisible();

  // The host brings them back as partner.
  await host.getByRole("button", { name: "Mudar Teste Beto de lugar" }).click();
  await host.screenshot({ path: ".context/screenshots/lobby-moving-other-390.png" });
  await us(host).getByRole("button", { name: "Mover Teste Beto pra este lugar" }).last().click();
  await expect(us(host).getByText("Teste Beto")).toBeVisible();
  await expect(us(guest).getByText("Teste Ana")).toBeVisible();

  // The host removes them, after confirming; the guest can pick a side again.
  await host.getByRole("button", { name: "Tirar Teste Beto da mesa" }).click();
  await expect(host.getByRole("heading", { name: "Tirar Teste Beto da mesa?" })).toBeVisible();
  await host.screenshot({ path: ".context/screenshots/lobby-remove-390.png" });
  await host.getByRole("button", { name: "Tirar da mesa" }).click();
  await expect(host.getByText("Teste Beto")).toBeHidden();
  await expect(guest.getByRole("heading", { name: "Teste Ana te chamou pra jogar" })).toBeVisible();

  await hostCtx.close();
  await guestCtx.close();
});

test("someone asks to sit at a public table from the list; the host lets them in", async ({ browser }) => {
  // Other specs leave tables behind on the local backend: a name only this run uses.
  const ana = `Teste A${Date.now().toString(36).slice(-5)}`;
  const hostCtx = await browser.newContext(phone);
  const host = await hostCtx.newPage();
  await host.goto("/");
  await host.getByLabel("Como você se chama?").fill(ana);
  await host.getByRole("button", { name: "Continuar" }).click();
  await createTable(host);
  await expect(host).toHaveURL(/\/sala\/[A-Z]{4}$/);
  await expect(host.getByRole("switch", { name: /Mesa aberta/ })).toHaveAttribute("aria-checked", "true");
  await host.screenshot({ path: ".context/screenshots/tables-lobby-switch-390.png" });
  await host.getByRole("button", { name: "Completar com robôs" }).click();
  await host.getByRole("button", { name: "Começar partida" }).click();
  await expect(host.getByRole("region", { name: "Sua mão" })).toBeVisible();

  const guestCtx = await browser.newContext(phone);
  const guest = await guestCtx.newPage();
  await guest.goto("/");
  await guest.getByLabel("Como você se chama?").fill("Teste Beto");
  await guest.getByRole("button", { name: "Continuar" }).click();
  await guest.getByRole("button", { name: "Ver mesas abertas" }).click();
  const row = guest.getByRole("listitem").filter({ hasText: `Mesa de ${ana}` });
  await expect(row).toContainText("1/4");
  await expect(row).toContainText("Jogando");
  await expect(row.getByRole("listitem")).toHaveText([`Time azul: ${ana}`]);
  await guest.screenshot({ path: ".context/screenshots/tables-list-390.png" });
  await row.getByRole("button", { name: "Pedir pra entrar" }).click();
  await expect(guest.getByText(`Esperando ${ana} responder…`)).toBeVisible();
  await guest.screenshot({ path: ".context/screenshots/tables-waiting-390.png" });

  // The host is asked in the middle of the game.
  const prompt = host.getByRole("alertdialog", { name: "Teste Beto quer entrar na sua mesa" });
  await expect(prompt).toBeVisible();
  await host.screenshot({ path: ".context/screenshots/tables-host-prompt-390.png" });
  await prompt.getByRole("button", { name: "Deixar entrar" }).click();
  await expect(prompt).toBeHidden();

  // Approved: the guest picks a free seat (a bot's) and lands at the table.
  await expect(guest.getByText(/A partida já começou/)).toBeVisible();
  await guest.screenshot({ path: ".context/screenshots/tables-choose-seat-390.png" });
  await guest.getByRole("button", { name: `Jogar com ${ana}` }).click();
  await expect(guest.getByRole("region", { name: "Sua mão" })).toBeVisible();
  await expect(host.locator("section[aria-labelledby='team-us']").getByText("Teste Beto")).toBeVisible();

  await hostCtx.close();
  await guestCtx.close();
});

test("a closed table shows in the list only after the host opens it", async ({ browser }) => {
  const hostCtx = await browser.newContext(phone);
  const host = await hostCtx.newPage();
  await host.goto("/");
  const priv = `Teste P${Date.now().toString(36).slice(-5)}`;
  await host.getByLabel("Como você se chama?").fill(priv);
  await host.getByRole("button", { name: "Continuar" }).click();
  // Asked before the table exists; closing the question creates nothing.
  await host.getByRole("button", { name: "Criar mesa" }).click();
  await expect(host.getByRole("dialog")).toBeVisible();
  await host.screenshot({ path: ".context/screenshots/create-sheet-390.png", animations: "disabled" });
  await host.getByRole("button", { name: "Fechar" }).click();
  await expect(host.getByRole("dialog")).toBeHidden();
  await expect(host).toHaveURL(/\/$/);
  await createTable(host, "fechada");
  const open = host.getByRole("switch", { name: /Mesa aberta/ });
  await expect(open).toHaveAttribute("aria-checked", "false");
  await expect(open).toContainText("Ao ligar, avisa o pessoal");
  await host.screenshot({ path: ".context/screenshots/lobby-closed-390.png" });

  const guest = await (await browser.newContext(phone)).newPage();
  await guest.goto("/");
  await guest.getByLabel("Como você se chama?").fill("Teste Olho");
  await guest.getByRole("button", { name: "Continuar" }).click();
  await guest.getByRole("button", { name: "Ver mesas abertas" }).click();
  await expect(guest.getByRole("heading", { name: "Mesas abertas" })).toBeVisible();
  await expect(guest.getByText(`Mesa de ${priv}`)).toBeHidden();
  // Opening it puts it in the list.
  await open.click();
  await expect(open).toContainText("Aparece em Mesas abertas");
  await guest.reload(); // the list loads when the screen opens
  await expect(guest.getByText(`Mesa de ${priv}`)).toBeVisible();
  await hostCtx.close();
});

for (const [width, height] of [
  [390, 844],
  [375, 667],
  [360, 780],
]) {
  test(`the home screen fits without scrolling, code first (${width}x${height})`, async ({ browser }) => {
    const ctx = await browser.newContext({ ...phone, viewport: { width, height } });
    const page = await ctx.newPage();
    await page.goto("/");
    await expect(page.getByLabel("Como você se chama?")).toBeVisible();
    const overflow = () => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
    expect(await overflow()).toBe(0);
    await page.getByLabel("Como você se chama?").fill("Teste Inicio");
    await page.getByRole("button", { name: "Continuar" }).click();
    const code = page.getByLabel("Código da mesa");
    const create = page.getByRole("button", { name: "Criar mesa" });
    await expect(code).toBeVisible();
    expect(await overflow()).toBe(0);
    // The code comes before the other ways in.
    expect((await code.boundingBox())!.y).toBeLessThan((await create.boundingBox())!.y);
    await expect(page.getByRole("button", { name: "Ver mesas abertas" })).toBeInViewport();
    await ctx.close();
  });
}
