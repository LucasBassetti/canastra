import { expect, test } from "@playwright/test";

// After a deploy: BASE_URL=https://… pnpm e2e e2e/smoke.spec.ts
// Checks the site loads and talks to the production backend, without creating any data.
const PROD_BACKEND = "wandering-gopher-65.convex.cloud";

test("the deployed site loads and uses the production backend", async ({ page }) => {
  test.skip(!process.env.BASE_URL, "deployed site only");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Convex talks over a WebSocket; a fresh visitor has no saved name, so nothing gets written.
  const backend = page.waitForEvent("websocket", {
    predicate: (ws) => ws.url().includes(PROD_BACKEND),
    timeout: 15_000,
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Canastra" })).toBeVisible();
  await backend;
  expect(errors).toEqual([]);
});
