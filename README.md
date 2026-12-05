# Canastra

Online Canastra (Brazilian rules) for 4 players in 2 teams, mobile-first PWA. Empty seats can be filled with bots.

- Rules (Portuguese, authoritative): [`REGRAS.md`](REGRAS.md)
- Design: [`docs/superpowers/specs/2026-12-05-canastra-design.md`](docs/superpowers/specs/2026-12-05-canastra-design.md)

## Stack

React 19 + Vite + TypeScript + Tailwind v4 on the client, Convex for the backend (queries, mutations, scheduler), `vite-plugin-pwa` for installability. Tests with Vitest, `convex-test` and Playwright. Biome for lint/format.

## Layout

```
engine/   Pure rules: cards, melds, plays, scoring, turn state machine, projectView
bot/      Rule-based bot: chooseAction(view) -> Action (sees only the player view)
sim/      Bot-vs-bot simulator (pnpm sim)
convex/   Backend: players, rooms, games (act, bot turns, absence takeover)
src/      React app: home, room lobby, table, round summary, install guide
e2e/      Playwright flow against the Convex dev deployment
```

The server keeps the full game state and only ever returns `projectView(state, seat)`, so no client (and no bot) can see other hands or the stock.

## Development

```bash
pnpm install
pnpm dev:backend   # Convex dev deployment (writes .env.local)
pnpm dev           # Vite on http://localhost:5173 (add --host to open it on a phone)
```

| Script | What it does |
|---|---|
| `pnpm test` | Engine, bot, UI helpers and backend tests |
| `pnpm e2e` | Creates a table with bots and plays a turn at 390px and 360px (uses the dev deployment) |
| `pnpm sim [games]` | Bot tournaments: bot vs baseline and bot vs bot |
| `pnpm lint` / `pnpm format` | Biome |
| `pnpm typecheck` | TypeScript |
| `pnpm icons` | Regenerates PWA icons from `public/icon.svg` |

## Deploy

Backend (Convex production):

```bash
npx convex deploy
```

Frontend (Vercel, free plan):

1. Import the GitHub repository in Vercel.
2. In the Convex dashboard, open the production deployment → Settings → generate a **Production deploy key**.
3. In Vercel → Project → Settings → Environment Variables, add `CONVEX_DEPLOY_KEY` with that key.
4. Deploy. `vercel.json` runs `npx convex deploy --cmd 'pnpm build'`, which deploys the Convex functions and builds the site with the right `VITE_CONVEX_URL`.

`public/_redirects` covers Cloudflare Pages / Netlify if you prefer those (build command `pnpm build`, output `dist`, env `VITE_CONVEX_URL=https://<prod>.convex.cloud`).
