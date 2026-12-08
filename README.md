# Canastra

Online Canastra (Brazilian rules) for 4 players in 2 teams, mobile-first PWA. Empty seats can be filled with bots.

Live: https://canastra-familia.vercel.app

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
pnpm dev:backend   # local Convex backend on 127.0.0.1:3212 (CONVEX_DEPLOYMENT=local:… in .env.local)
pnpm dev           # Vite on http://localhost:5173 (add --host to open it on a phone)
```

| Script | What it does |
|---|---|
| `pnpm test` | Engine, bot, UI helpers and backend tests |
| `pnpm e2e` | Plays through the table, lobby and gestures on the local backend (starts it and Vite). `BASE_URL=https://… pnpm e2e` only runs the read-only smoke check against a deployed site: specs that create players and games skip there |
| `pnpm sim [games]` | Bot tournaments: bot vs baseline and bot vs bot |
| `pnpm lint` / `pnpm format` | Biome |
| `pnpm typecheck` | TypeScript |
| `pnpm icons` | Regenerates PWA icons from `public/icon.svg` |

## Free plan budget

Convex's free plan limits database reads and writes per month (1 GB). To stay well under it:

- Games are stored compactly (`engine/codec.ts`: cards as ids) with only the last events of the round; the full log lives in `gameEvents`, one small row per event, read only by bots (`convex/gameStore.ts`).
- Bots play a whole turn in one write; heartbeats skip the game unless a player comes back; drafts have their own small table.
- Development and e2e run against a local backend, so they don't count. `node scripts/convex-local.mjs run <fn>` runs a function on it (plain `npx convex run` asks the cloud API about the local deployment and can fail).

## Deploy

Backend (Convex production):

```bash
npx convex deploy
```

Frontend (Vercel, free plan): the project builds with `pnpm build`. Production builds read the backend URL from `.env.production` (`VITE_CONVEX_PROD_URL=https://wandering-gopher-65.convex.cloud`, team `lblabs`, project `canastra-85012`), so no dashboard variable is needed. It is a public URL, not a secret.

`public/_redirects` covers Cloudflare Pages / Netlify if you prefer those (build command `pnpm build`, output `dist`, env `VITE_CONVEX_URL=https://<prod>.convex.cloud`).
