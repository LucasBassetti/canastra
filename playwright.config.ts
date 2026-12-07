import { defineConfig } from "@playwright/test";

// A port of its own: 5173 is often taken by other projects' dev servers, and reusing one of
// those would test the wrong app.
const PORT = Number(process.env.E2E_PORT ?? 5199);
// BASE_URL=https://… pnpm e2e runs the suite against a deployed site instead of the dev server.
const baseURL = process.env.BASE_URL ?? `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "e2e",
  use: { baseURL },
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: `pnpm dev --port ${PORT} --strictPort`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: true,
      },
});
