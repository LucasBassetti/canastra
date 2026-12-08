import { type BrowserContext, expect, type Page, test } from "@playwright/test";

// Uses the dev-only table preview (/dev/mesa), which deployed sites don't have.
test.skip(!!process.env.BASE_URL, "dev server only");

// Real touch input (CDP), since a finger behaves differently from a mouse: it trembles while
// holding, and the browser applies touch rules (callouts, implicit pointer capture).
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };

async function touchPath(
  ctx: BrowserContext,
  page: Page,
  points: Array<[number, number]>,
  holdMs: number,
  tremble = true,
) {
  const cdp = await ctx.newCDPSession(page);
  const send = (type: string, x = 0, y = 0) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const [[x0, y0], ...rest] = points as [[number, number], ...Array<[number, number]>];
  await send("touchStart", x0, y0);
  // Hold, with a small tremble like a real finger unless asked to stay perfectly still.
  if (holdMs > 0 && !tremble) await page.waitForTimeout(holdMs);
  if (holdMs > 0 && tremble) {
    await send("touchMove", x0 + 5, y0 + 4);
    await page.waitForTimeout(holdMs / 2);
    await send("touchMove", x0 + 9, y0 + 3);
    await page.waitForTimeout(holdMs / 2);
  }
  for (const [x, y] of rest) {
    await send("touchMove", x, y);
    await page.waitForTimeout(16);
  }
  await send("touchEnd");
}

test("pressing a card and dragging (even with a trembling finger) reorders the hand", async ({ browser }) => {
  const ctx = await browser.newContext(phone);
  const page = await ctx.newPage();
  await page.goto("/dev/mesa");
  const cards = page.getByRole("region", { name: "Sua mão" }).getByRole("button");
  const firstName = await cards.first().getAttribute("aria-label");
  const a = (await cards.first().boundingBox())!;
  const b = (await cards.nth(4).boundingBox())!;
  const steps: Array<[number, number]> = [[a.x + 15, a.y + 20]];
  for (let i = 1; i <= 15; i++) steps.push([a.x + 15 + ((b.x + 20 - a.x - 15) * i) / 15, a.y + 16]);
  await touchPath(ctx, page, steps, 120);
  await expect(cards.first()).not.toHaveAttribute("aria-label", firstName ?? "");
  await ctx.close();
});

test("holding still, then sliding, selects cards instead of dragging", async ({ browser }) => {
  const ctx = await browser.newContext(phone);
  const page = await ctx.newPage();
  await page.goto("/dev/mesa");
  const hand = page.getByRole("region", { name: "Sua mão" });
  const cards = hand.getByRole("button");
  const a = (await cards.nth(0).boundingBox())!;
  const b = (await cards.nth(3).boundingBox())!;
  const steps: Array<[number, number]> = [[a.x + 10, a.y + 20]];
  for (let i = 1; i <= 10; i++) steps.push([a.x + 10 + ((b.x + 10 - a.x - 10) * i) / 10, a.y + 20]);
  await touchPath(ctx, page, steps, 500, false);
  await expect(hand.getByRole("button", { pressed: true })).toHaveCount(4);
  await ctx.close();
});
