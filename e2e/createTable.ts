import type { Page } from "@playwright/test";

/** From the home screen: creates a table, open to everyone or only for people with the code. */
export async function createTable(page: Page, kind: "aberta" | "fechada" = "aberta") {
  await page.getByRole("button", { name: "Criar mesa" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: `Mesa ${kind}` })
    .click();
}
