import { expect, test } from "@playwright/test";

// Layout check on the dev-only fixture table (/dev/mesa). Skipped against deployed sites.
test.skip(!!process.env.BASE_URL, "dev-only route");

for (const vp of [
  { name: "390", width: 390, height: 844 },
  { name: "safari-402", width: 402, height: 745 },
  { name: "360", width: 360, height: 780 },
]) {
  test(`fixture table fits (${vp.name})`, async ({ browser }) => {
    const page = await browser.newPage({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
    });
    await page.goto("/dev/mesa");
    await expect(page.getByRole("heading", { name: /Eles/ })).toBeVisible();
    await page.screenshot({ path: `.context/screenshots/layout-${vp.name}.png` });
    await page.getByRole("region", { name: "Sua mão" }).getByRole("button").first().click();
    await page.screenshot({ path: `.context/screenshots/layout-${vp.name}-selected.png` });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
}

test("dragging a card rearranges the hand", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await page.goto("/dev/mesa");
  const hand = page.getByRole("region", { name: "Sua mão" }).getByRole("button");
  const first = hand.first();
  const firstName = await first.getAttribute("aria-label");
  const target = hand.nth(5);
  const from = (await first.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + 10, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 30, from.y + 20, { steps: 5 });
  await page.mouse.move(to.x + to.width / 2, to.y + 20, { steps: 15 });
  await page.mouse.up();
  await expect(hand.first()).not.toHaveAttribute("aria-label", firstName ?? "");
  // A drag must not select the card.
  await expect(
    page.getByRole("region", { name: "Sua mão" }).getByRole("button", { pressed: true }),
  ).toHaveCount(0);
});

test("hand summary stays inside its row when the hand has many melds", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 3 });
  await page.goto("/dev/mesa?abrir");
  const organize = page.getByRole("button", { name: "Organizar" });
  const progress = page.getByRole("img", { name: /Pra abrir/ });
  await expect(progress).toBeVisible();
  const o = (await organize.boundingBox())!;
  const p = (await progress.boundingBox())!;
  expect(p.x + p.width).toBeLessThanOrEqual(o.x);
  await page.screenshot({ path: ".context/screenshots/layout-many-melds-360.png" });
});

test("staging a meld keeps the footer to one compact row", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 402, height: 745 }, deviceScaleFactor: 3 });
  await page.goto("/dev/mesa");
  // Melds already on the table don't animate when it opens.
  await expect(page.locator(".card-enter")).toHaveCount(0);
  await page
    .getByRole("button", { name: /Selecionar jogo de/ })
    .first()
    .click();
  await page.getByRole("button", { name: /novo jogo/i }).click();
  // The meld just laid down animates in, card by card.
  await expect(page.locator(".card-enter").first()).toBeVisible();
  const undo = page.getByRole("button", { name: "Desfazer" });
  await expect(undo).toBeVisible();
  const box = (await undo.boundingBox())!;
  // Footer button is compact, not a full-width bar.
  expect(box.width).toBeLessThan(200);
  await page.screenshot({ path: ".context/screenshots/layout-staged-402.png" });
});

for (const vp of [
  { name: "402x745", width: 402, height: 745 },
  { name: "375x667", width: 375, height: 667 },
  { name: "360x640", width: 360, height: 640 },
]) {
  test(`crowded table keeps every meld and card on screen (${vp.name})`, async ({ browser }) => {
    const page = await browser.newPage({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 3,
    });
    await page.goto("/dev/mesa?cheia");
    await page.waitForTimeout(300); // panels fit their card size after the first measure
    await page.screenshot({ path: `.context/screenshots/crowded-${vp.name}.png` });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    // Every meld sits fully inside its team panel (nothing hidden behind a scroll).
    for (const panel of await page.locator("section[aria-labelledby^='team-']").all()) {
      const box = (await panel.boundingBox())!;
      for (const meld of await panel
        .locator("[role='img'], button[aria-label*='jogo'], button[aria-label*='canastra']")
        .all()) {
        const m = (await meld.boundingBox())!;
        expect(m.y + m.height).toBeLessThanOrEqual(box.y + box.height + 1);
      }
    }
    // Every hand card is fully on screen: within the width and above the bottom edge.
    for (const card of await page.getByRole("region", { name: "Sua mão" }).getByRole("button").all()) {
      const c = (await card.boundingBox())!;
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x + c.width).toBeLessThanOrEqual(vp.width + 1);
      expect(c.y + c.height).toBeLessThanOrEqual(vp.height + 1);
    }
    await page.screenshot({ path: `.context/screenshots/crowded-${vp.name}.png` });
  });
}

test("both teams get similar card sizes when one side has many more melds", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 402, height: 745 }, deviceScaleFactor: 3 });
  await page.goto("/dev/mesa?desigual");
  const readWidths = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("section[aria-labelledby^='team-']")].map((s) =>
        Number.parseFloat(getComputedStyle(s).getPropertyValue("--meld-card-w")),
      ),
    );
  // Wait until both panels have measured themselves.
  await expect.poll(async () => (await readWidths()).filter((w) => w > 0).length).toBe(2);
  await page.waitForTimeout(200);
  const [them, us] = (await readWidths()) as [number, number];
  expect(us).toBeGreaterThanOrEqual(them * 0.9);
  await page.screenshot({ path: ".context/screenshots/lopsided-402x745.png" });
});

async function dragTo(
  page: import("@playwright/test").Page,
  from: import("@playwright/test").Locator,
  to: import("@playwright/test").Locator,
) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + 20);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2, a.y - 10, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 20 });
  await page.mouse.up();
}

test("dragging a hand card onto one of our melds adds it there", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto("/dev/mesa");
  const ours = page.locator("section[aria-labelledby='team-us']");
  const clubs = ours.locator("[aria-label*='jogo limpo de paus, 4 cartas']");
  await expect(clubs).toBeVisible();
  await dragTo(page, page.getByRole("button", { name: /^8 de paus/ }), clubs);
  await expect(ours.locator("[aria-label*='jogo limpo de paus, 5 cartas']")).toBeVisible();
  await expect(page.getByRole("button", { name: "Desfazer" })).toBeVisible();
});

test("dragging a hand card onto the pile discards it", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto("/dev/mesa");
  await dragTo(
    page,
    page.getByRole("button", { name: /^Rei de copas/ }),
    page.getByRole("button", { name: /^Pegar o lixo|no lixo/ }),
  );
  // The fixture's send() is a no-op, so the discard just has to be accepted without an error.
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a team panel doesn't grow past what its melds need", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 3 });
  await page.goto("/dev/mesa?abrir"); // their side has one meld, ours none: lots of spare height
  const them = page.locator("section[aria-labelledby='team-them']");
  await expect(them).toBeVisible();
  const box = (await them.boundingBox())!;
  // One row of full-size melds plus the header fits well under 200px.
  expect(box.height).toBeLessThan(200);
  await page.screenshot({ path: ".context/screenshots/spare-height-402.png" });
});

test("the stock calls for attention when it's time to draw", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
  await page.goto("/dev/mesa?cheia"); // draw phase
  const stock = page.getByRole("button", { name: /Comprar do monte/ });
  await expect(stock.locator(".draw-cue")).toBeVisible();
  await expect(stock.getByText("Comprar", { exact: true })).toBeVisible();
  await page.screenshot({
    path: ".context/screenshots/draw-cue-390.png",
    clip: { x: 0, y: 300, width: 390, height: 260 },
  });

  await page.goto("/dev/mesa"); // play phase: no cue
  await expect(page.locator(".draw-cue")).toHaveCount(0);
});

test("selecting a card marks only the melds it fits", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto("/dev/mesa");
  const ours = page.locator("section[aria-labelledby='team-us']");
  const clubs = ours.getByRole("button", { name: /jogo limpo de paus, 4 cartas/ });
  const hearts = ours.getByRole("button", { name: /canastra limpa de copas/ });
  const opacity = (l: typeof clubs) => l.evaluate((el) => getComputedStyle(el).opacity);

  await page.getByRole("button", { name: /^8 de paus/ }).click();
  await expect.poll(() => opacity(hearts)).toBe("0.45");
  expect(await opacity(clubs)).toBe("1");
  await expect(page.getByText("Toque num jogo marcado ou no lixo")).toBeVisible();
  await page.screenshot({ path: ".context/screenshots/fit-highlight-390.png" });

  // A wild fits both melds.
  await page.getByRole("button", { name: /^8 de paus/ }).click();
  await page.getByRole("button", { name: /^2 de ouros/ }).click();
  await expect.poll(() => opacity(hearts)).toBe("1");
});

test("while dragging, only the melds the card fits light up", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto("/dev/mesa");
  const ours = page.locator("section[aria-labelledby='team-us']");
  const clubs = ours.locator("[aria-label*='jogo limpo de paus, 4 cartas']");
  const hearts = ours.locator("[aria-label*='canastra limpa de copas']");
  const card = page.getByRole("button", { name: /^8 de paus/ });
  const a = (await card.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + 20);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2, a.y - 60, { steps: 8 });
  await expect.poll(() => hearts.evaluate((el) => getComputedStyle(el).opacity)).toBe("0.45");
  await expect(clubs).toHaveCSS("outline-style", "dashed");
  await page.screenshot({ path: ".context/screenshots/fit-drag-390.png" });
  await page.mouse.up();
});

test("a discard that fits the hand gets the pile cue instead of the stock", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2 });
  await page.goto("/dev/mesa?lixo");
  await expect(page.locator(".pile-cue")).toHaveCount(1);
  await expect(page.locator(".draw-cue")).toHaveCount(0);
  await expect(page.getByText(/^Pegar · \d+/)).toBeVisible();
  // The hand bar adds up the melds lined up in the hand; beside it, the most it can open with (here
  // through the pile).
  await expect(page.getByRole("img", { name: "Pra abrir: 60 de 100 pontos, dá pra chegar a" })).toBeVisible();
});

for (const width of [390, 360]) {
  test(`a take can be cancelled, back to drawing with the pile cue (${width}px)`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width, height: 800 }, deviceScaleFactor: 2 });
    await page.goto("/dev/mesa?lixo");
    await page.getByRole("button", { name: /^Pegar o lixo, / }).click();
    // "Cancelar" is spelled out next to the big button, both on one row.
    const cancel = page.getByRole("button", { name: "Cancelar", exact: true });
    await expect(cancel).toHaveText("Cancelar");
    const take = page.getByRole("button", { name: "Pegar o lixo", exact: true });
    const [c, tk] = [(await cancel.boundingBox())!, (await take.boundingBox())!];
    expect(Math.abs(c.y - tk.y)).toBeLessThan(2);
    expect(tk.x + tk.width).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `.context/screenshots/take-cancel-${width}.png` });

    await cancel.click();
    await expect(page.locator(".pile-cue")).toHaveCount(1);
    await expect(page.getByText(/^Pegar · \d+/)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Comprar do monte/ })).toBeEnabled();
    await expect(take).toBeHidden();
  });
}

for (const width of [402, 360]) {
  test(`taking the pile shows the points and a full-width button (${width}px)`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width, height: 800 }, deviceScaleFactor: 2 });
    await page.goto("/dev/mesa?lixo");
    await page.getByRole("button", { name: /^Pegar o lixo, / }).click();
    const status = page.locator("section[aria-live]");
    await expect(status.getByRole("img", { name: "Pra abrir: 100 de 100 pontos" })).toBeVisible();
    const take = page.getByRole("button", { name: "Pegar o lixo", exact: true });
    await expect(take).toBeEnabled();
    const box = (await take.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(await take.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

    // A fourth meld: the panel grows (or the cards shrink) so nothing is cut off.
    for (const n of [/^2 de paus/, /^6 de paus/, /^8 de paus/])
      await page.getByRole("button", { name: n }).click();
    await page.getByRole("button", { name: /novo jogo/i }).click();
    await expect(status.getByRole("img", { name: "Pra abrir: 125 de 100 pontos" })).toBeVisible();
    const area = page.locator("section[aria-labelledby='team-us'] > div").last();
    await expect.poll(() => area.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  });
}

test("with the stock empty, tapping the stock ends the round", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto("/dev/mesa?fim");
  const stock = page.getByRole("button", { name: "Encerrar rodada" });
  await expect(stock).toBeEnabled();
  await expect(page.getByText("Toque no monte pra encerrar")).toBeVisible();
  await page.waitForTimeout(900);
  await page.screenshot({ path: ".context/screenshots/stock-out-390.png" });
  await stock.click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { lastAction?: { type: string } }).lastAction?.type ?? null),
    )
    .toBe("endRound");
});

test("a meld being laid down can be dragged back to the hand", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto("/dev/mesa?lixo");
  await page.getByRole("button", { name: /^Pegar o lixo, / }).click();
  const ours = page.locator("section[aria-labelledby='team-us']");
  const staged = ours.getByRole("button", { name: /jogo/ });
  const before = await staged.count();
  expect(before).toBeGreaterThan(1);
  // Drag the last staged meld onto the hand.
  const from = (await staged.last().boundingBox())!;
  const hand = (await page.getByRole("region", { name: "Sua mão" }).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 20, { steps: 4 });
  await page.mouse.move(hand.x + hand.width / 2, hand.y + hand.height / 2, { steps: 20 });
  await page.mouse.up();
  await expect(staged).toHaveCount(before - 1);
});

test("holding a card and sliding selects the cards passed", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto("/dev/mesa");
  const cards = page.getByRole("region", { name: "Sua mão" }).getByRole("button");
  const a = (await cards.nth(0).boundingBox())!;
  const b = (await cards.nth(3).boundingBox())!;
  await page.mouse.move(a.x + 10, a.y + 20);
  await page.mouse.down();
  await page.waitForTimeout(500); // long press: selecting mode
  await page.mouse.move(b.x + 10, b.y + 20, { steps: 12 });
  await page.mouse.up();
  await expect(
    page.getByRole("region", { name: "Sua mão" }).getByRole("button", { pressed: true }),
  ).toHaveCount(4);
});

test("the discard target (sort button spot) only discards after the card rests on it", async ({
  browser,
}) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto("/dev/mesa");
  const hand = page.getByRole("region", { name: "Sua mão" });
  const lastAction = () =>
    page.evaluate(() => (window as unknown as { lastAction?: { type: string } }).lastAction?.type ?? null);
  const hold = async () => {
    const from = (await hand.getByRole("button").last().boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + 20);
    await page.mouse.down();
    // Well under the 350 ms after which holding still selects instead of dragging.
    await page.waitForTimeout(80);
    await page.mouse.move(from.x + from.width / 2, from.y + 10, { steps: 3 });
  };
  const bar = page.getByRole("img", { name: /pra descartar/ });

  // Passing over it and letting go right away: nothing is discarded.
  await hold();
  await expect(bar).toHaveAttribute("aria-label", "Segure aqui pra descartar");
  const z = (await bar.boundingBox())!;
  await page.mouse.move(z.x + z.width / 2, z.y + z.height / 2, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  expect(await lastAction()).toBeNull();

  // Resting on it: the bar fills, then a release discards.
  await hold();
  await page.mouse.move(z.x + z.width / 2, z.y + z.height / 2, { steps: 4 });
  await expect(bar).toHaveAttribute("aria-label", "Solte pra descartar");
  await page.screenshot({ path: ".context/screenshots/discard-armed.png" });
  await page.mouse.up();
  await expect.poll(lastAction).toBe("commitTurn");
});

test("selecting one card turns the sort button into a trash button that discards it", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto("/dev/mesa");
  const cards = page.getByRole("region", { name: "Sua mão" }).getByRole("button");
  const trash = page.getByRole("button", { name: "Descartar a carta escolhida" });
  const sort = page.getByRole("button", { name: "Organizar" });
  await expect(sort).toBeVisible();
  await expect(trash).toHaveCount(0);
  await cards.nth(0).click();
  await expect(trash).toBeVisible();
  await expect(sort).toHaveCount(0);
  await page.screenshot({
    path: ".context/screenshots/trash-on-select.png",
    clip: { x: 0, y: 600, width: 390, height: 244 },
  });
  // Two cards selected: back to sorting.
  await cards.nth(1).click();
  await expect(sort).toBeVisible();
  await cards.nth(1).click();
  await trash.click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { lastAction?: { type: string } }).lastAction?.type ?? null),
    )
    .toBe("commitTurn");
});

test("dragging selected cards moves them all, together", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto("/dev/mesa");
  const cards = page.getByRole("region", { name: "Sua mão" }).getByRole("button");
  // Names without the ", nova"/", do lixo" badges, and only once the hand is on screen.
  const names = async () =>
    (await cards.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? ""))).map(
      (n) => n.split(",")[0],
    );
  await expect(cards.first()).toBeVisible();
  const before = await names();
  const picked = [before[0], before[1], before[2]];
  for (const i of [0, 1, 2]) await cards.nth(i).click();
  const from = (await cards.nth(1).boundingBox())!;
  const to = (await cards.nth(6).boundingBox())!;
  await page.mouse.move(from.x + 12, from.y + 30);
  await page.mouse.down();
  await page.mouse.move(from.x + 12, from.y + 10, { steps: 3 });
  await page.mouse.move(to.x + to.width / 2, to.y + 30, { steps: 15 });
  await page.screenshot({
    path: ".context/screenshots/drag-group.png",
    clip: { x: 0, y: 560, width: 390, height: 284 },
  });
  await page.mouse.up();
  const after = await names();
  const at = after.indexOf(picked[0] ?? "");
  expect(at).toBeGreaterThan(0);
  expect(after.slice(at, at + 3)).toEqual(picked);
});

for (const [width, height] of [
  [390, 844],
  [375, 667],
]) {
  test(`an empty side shows "Nenhum jogo baixado" in full next to a crowded one (${width}x${height})`, async ({
    browser,
  }) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    await page.goto("/dev/mesa?vazia");
    const empty = page.getByText("Nenhum jogo baixado");
    const panel = page.locator("section", { has: empty });
    await expect(empty).toBeVisible();
    const [text, box] = [(await empty.boundingBox())!, (await panel.boundingBox())!];
    expect(text.y + text.height).toBeLessThanOrEqual(box.y + box.height - 2);
    // The hand still fits on screen.
    const hand = (await page.getByRole("region", { name: "Sua mão" }).boundingBox())!;
    expect(hand.y + hand.height).toBeLessThanOrEqual(height);
    await page.screenshot({ path: `.context/screenshots/empty-rivals-${width}x${height}.png` });
  });
}

for (const width of [402, 360]) {
  test(`whose turn it is reads cleanly for short and long names (${width}px)`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width, height: 800 }, deviceScaleFactor: 2 });
    const heading = page.locator("section[aria-live] p").filter({ hasText: "Vez de" });
    // The common names stay on one line.
    for (const name of ["Nete", "Rodrigo"]) {
      await page.goto(`/dev/mesa?vez=${name}`);
      await expect(heading).toHaveText(`Vez de ${name}`);
      await page.screenshot({ path: `.context/screenshots/turn-${name}-${width}.png` });
      if (width >= 390) expect((await heading.boundingBox())!.height).toBeLessThan(26);
    }
    // A long one wraps before the name, which stays whole and inside the panel.
    await page.goto("/dev/mesa?vez=Ramon Filipe");
    const name = heading.getByText("Ramon Filipe");
    await expect(name).toBeVisible();
    expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: `.context/screenshots/turn-longo-${width}.png` });
  });
}

for (const width of [402, 360]) {
  test(`the opening total adds up the melds shown, with the hand's maximum beside (${width}px)`, async ({
    browser,
  }) => {
    const page = await browser.newPage({ viewport: { width, height: 800 }, deviceScaleFactor: 2 });
    await page.goto("/dev/mesa?max");
    await expect(
      page.getByRole("img", { name: "Pra abrir: 35 de 120 pontos, dá pra chegar a 85" }),
    ).toHaveText("3585/120");
    await page.goto("/dev/mesa?max=2");
    const total = page.getByRole("img", { name: "Pra abrir: 95 de 120 pontos, dá pra chegar a 105" });
    await expect(total).toBeVisible();
    // On a regular phone all three melds fit beside it.
    const last = (await page.getByRole("button", { name: "Selecionar jogo de 55 pontos" }).boundingBox())!;
    if (width >= 390) expect(last.x + last.width).toBeLessThanOrEqual((await total.boundingBox())!.x);
    await page.screenshot({ path: `.context/screenshots/opening-max-${width}.png` });
  });
}

test("a bot taking over shows as the robot, without squeezing the names, and turns back", async ({
  browser,
}) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto("/dev/mesa");
  const chip = page.locator("[data-seat='3']");
  await expect(chip.locator("svg")).toHaveCount(0);
  const before = (await chip.boundingBox())!.width;
  const toggle = () => page.evaluate(() => window.dispatchEvent(new Event("toggle-takeover")));
  await toggle();
  await expect(chip.locator("[data-arrived]")).toBeVisible();
  await expect(chip.locator("[data-arrived]")).toHaveCount(0);
  await expect(chip.locator("svg")).toHaveCount(1);
  await expect(chip).toContainText("José");
  expect((await chip.boundingBox())!.width).toBeCloseTo(before, 0);
  await toggle();
  await expect(chip.locator("[data-arrived]")).toBeVisible();
  await expect(chip.locator("svg")).toHaveCount(0);
});

test("a pile that only opens with a shorter run can be taken; short of points, it says how many", async ({
  browser,
}) => {
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 });
  await page.goto("/dev/mesa?minimo=100");
  await expect(page.getByText("encaixa!")).toBeVisible();
  await page.getByRole("button", { name: /^Pegar o lixo/ }).click();
  await expect(page.getByRole("button", { name: "Pegar o lixo", exact: true })).toBeEnabled();
  await page.screenshot({ path: ".context/screenshots/take-shorter-run-393.png" });

  await page.goto("/dev/mesa?minimo=120");
  await expect(page.getByText("encaixa, faltam 5 pts")).toBeVisible();
});
