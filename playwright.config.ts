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
    : [
        // Local Convex backend (CONVEX_DEPLOYMENT=local:… in .env.local): tests never touch the
        // cloud deployments, whose free plan limits database reads and writes.
        {
          command: "npx convex dev --tail-logs disable",
          url: "http://127.0.0.1:3212/version",
          reuseExistingServer: true,
          timeout: 120_000,
        },
        {
          command: `pnpm dev --port ${PORT} --strictPort`,
          url: `http://localhost:${PORT}`,
          reuseExistingServer: true,
        },
      ],
});
