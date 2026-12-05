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
    // Every hand card is within the viewport width.
    for (const card of await page.getByRole("region", { name: "Sua mão" }).getByRole("button").all()) {
      const c = (await card.boundingBox())!;
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x + c.width).toBeLessThanOrEqual(vp.width + 1);
    }
    await page.screenshot({ path: `.context/screenshots/crowded-${vp.name}.png` });
  });
}
