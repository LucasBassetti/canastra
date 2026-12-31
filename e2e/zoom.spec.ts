import { expect, type Page, test } from "@playwright/test";

// Enlarging a team's melds on the dev-only fixture table (/dev/mesa). Skipped against deployed sites.
test.skip(!!process.env.BASE_URL, "dev-only route");

async function openTable(page: Page, query: string) {
  await page.goto(`/dev/mesa${query}`);
  await expect(page.getByRole("heading", { name: /Eles/ })).toBeVisible();
  await page.waitForTimeout(300); // panels fit their card size after the first measure
}
const cardWidth = (page: Page, side: "us" | "them") =>
  page
    .locator(`section[aria-labelledby='team-${side}']`)
    .evaluate((el) => Number((el as HTMLElement).dataset.meldCardW));
const handTop = async (page: Page) => (await page.getByRole("region", { name: "Sua mão" }).boundingBox())!.y;
const pick = (page: Page, name: RegExp) =>
  page
    .getByRole("region", { name: "Sua mão" })
    .getByRole("button", { name })
    .click({ position: { x: 10, y: 20 } });

for (const [width, height] of [
  [402, 812],
  [360, 640],
] as const) {
  test(`magnifiers enlarge one side at a time and nothing leaves the screen (${width}x${height})`, async ({
    browser,
  }) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    await openTable(page, "?cheia");
    const before = { us: await cardWidth(page, "us"), them: await cardWidth(page, "them") };
    const hand = await handTop(page);
    const expectAllVisible = async () => {
      await page.waitForTimeout(450); // the glide
      expect(await handTop(page)).toBeCloseTo(hand, 0);
      for (const panel of await page.locator("section[aria-labelledby^='team-']").all()) {
        const box = (await panel.boundingBox())!;
        for (const meld of await panel.locator("[data-glide^='meld-']").all()) {
          const m = (await meld.boundingBox())!;
          expect(m.y + m.height).toBeLessThanOrEqual(box.y + box.height + 1);
          expect(m.x).toBeGreaterThanOrEqual(box.x);
          expect(m.x + m.width).toBeLessThanOrEqual(box.x + box.width + 1);
        }
      }
    };

    await page.getByRole("button", { name: "Ampliar os jogos deles" }).click();
    await expect.poll(() => cardWidth(page, "them")).toBeGreaterThan(before.them * 1.3);
    await expectAllVisible();
    // The stock stays at hand in the thin strip.
    await expect(page.getByRole("button", { name: /Comprar do monte/ })).toBeEnabled();
    const enlarged = await cardWidth(page, "them");

    // The other magnifier switches sides.
    await page.getByRole("button", { name: "Ampliar os nossos jogos" }).click();
    await expect.poll(() => cardWidth(page, "us")).toBeGreaterThan(before.us * 1.3);
    expect(await cardWidth(page, "them")).toBeLessThan(enlarged);
    await expectAllVisible();

    // The same one again: back to normal.
    await page.getByRole("button", { name: "Diminuir os nossos jogos" }).click();
    await expect.poll(() => cardWidth(page, "us")).toBe(before.us);
    expect(await cardWidth(page, "them")).toBe(before.them);
  });
}

test("with the automatic zoom off, picking cards moves nothing", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 402, height: 812 } });
  await openTable(page, "?cheia&jogar");
  const before = [await cardWidth(page, "us"), await cardWidth(page, "them")];
  await pick(page, /^Ás de espadas/);
  await page.waitForTimeout(3600); // longer than the automatic zoom waits for one card
  expect([await cardWidth(page, "us"), await cardWidth(page, "them")]).toEqual(before);
  await expect(page.locator(".slim-strip")).toHaveCount(0);
});

test("the automatic zoom follows the turn until a magnifier is touched", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 402, height: 812 } });
  await openTable(page, "?cheia&jogar&zoom");
  // After drawing nothing is enlarged yet, so the middle keeps its size.
  const strip = page.locator(".slim-strip");
  await page.waitForTimeout(700);
  await expect(strip).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Diminuir/ })).toHaveCount(0);

  // A card that fits none of our melds: theirs, but only after a while (another tap may follow).
  await pick(page, /^Ás de espadas/);
  await page.waitForTimeout(2000);
  await expect(page.getByRole("button", { name: /^Diminuir/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Diminuir os jogos deles" })).toBeVisible();
  await expect(strip).toBeVisible();
  // Letting go of it puts the table back.
  await pick(page, /^Ás de espadas/);
  await expect(page.getByRole("button", { name: /^Diminuir/ })).toHaveCount(0);
  await expect(strip).toHaveCount(0);
  // A meld from the hand: ours.
  await page.getByRole("button", { name: /Selecionar jogo de 25/ }).click();
  const shrinkOurs = page.getByRole("button", { name: "Diminuir os nossos jogos" });
  await expect(shrinkOurs).toBeVisible();

  // The same when the whole meld is let go, card by card; laying it down keeps ours enlarged.
  const picked = page.getByRole("region", { name: "Sua mão" }).locator("button[aria-pressed='true']");
  for (let left = await picked.count(); left > 0; left--) {
    await picked.first().click({ position: { x: 10, y: 20 } });
    await expect(picked).toHaveCount(left - 1);
  }
  await expect(page.getByRole("button", { name: /^Diminuir/ })).toHaveCount(0);
  await page.getByRole("button", { name: /Selecionar jogo de 25/ }).click();
  await page.getByRole("button", { name: /novo jogo/i }).click();
  await page.waitForTimeout(700);
  await expect(shrinkOurs).toBeVisible();

  // Touching a magnifier stops the automatic zoom for the rest of the turn.
  await shrinkOurs.click();
  await expect(strip).toHaveCount(0);
  await page.getByRole("button", { name: /Selecionar jogo de 30/ }).click();
  await page.waitForTimeout(700);
  await expect(page.getByRole("button", { name: /^Diminuir/ })).toHaveCount(0);
});

test("going for the pile enlarges our melds; cancelling puts the table back", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 402, height: 812 } });
  await openTable(page, "?fim&lixo&zoom");
  await page.getByRole("button", { name: /Pegar o lixo/ }).click();
  await expect(page.getByRole("button", { name: "Diminuir os nossos jogos" })).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("button", { name: /^Diminuir/ })).toHaveCount(0);
});

for (const width of [402, 390, 375, 360]) {
  test(`names, magnifier and big scores fit in the header, undo in the hand bar (${width}px)`, async ({
    browser,
  }) => {
    const page = await browser.newPage({ viewport: { width, height: 844 }, deviceScaleFactor: 2 });
    await openTable(page, "?cheia&jogar&placar=4905,-1250");
    await page.getByRole("button", { name: /Selecionar jogo de 30/ }).click();
    await page.getByRole("button", { name: /novo jogo/i }).click();
    // Undo sits right after the menu; the sort (or trash) button stays at the other end.
    const undo = (await page.getByRole("button", { name: "Desfazer" }).boundingBox())!;
    const menu = (await page.getByRole("button", { name: "Menu" }).boundingBox())!;
    const sort = (await page.getByRole("button", { name: "Organizar" }).boundingBox())!;
    expect(undo.x).toBeGreaterThan(menu.x + menu.width);
    expect(undo.x + undo.width).toBeLessThan(sort.x - 60);
    expect(sort.x + sort.width).toBeLessThanOrEqual(width);
    // The card drawn from the stock is in that meld: still a draw, not a pile take.
    await expect(page.getByText("Você pegou o lixo")).toHaveCount(0);
    await page.waitForTimeout(400);
    const headers = await page.locator("section > header").evaluateAll((all) =>
      all.map((h) => {
        const boxes = [...h.querySelectorAll("h2, [data-seat], button")].map((e) =>
          e.getBoundingClientRect(),
        );
        return {
          overlaps: boxes.some((b, i) => i > 0 && b.left < (boxes[i - 1] as DOMRect).right),
          overflows: (boxes.at(-1) as DOMRect).right > h.getBoundingClientRect().right,
          cut: [...h.querySelectorAll("[data-seat] .truncate")]
            .filter((e) => !e.closest(".sr-only") && e.scrollWidth > e.clientWidth)
            .map((e) => e.textContent),
        };
      }),
    );
    for (const h of headers) expect(h).toEqual({ overlaps: false, overflows: false, cut: [] });
  });
}
