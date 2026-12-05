import { defineConfig } from "@playwright/test";

// BASE_URL=https://… pnpm e2e runs the suite against a deployed site instead of the dev server.
const baseURL = process.env.BASE_URL ?? "http://localhost:5173";

export default defineConfig({
  testDir: "e2e",
  use: { baseURL },
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: "pnpm dev --port 5173 --strictPort",
        url: "http://localhost:5173",
        reuseExistingServer: true,
      },
});
