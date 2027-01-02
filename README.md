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

## Table voice

Voice requires two human players in the current game. A bot playing for an absent player does not count. The microphone button joins, then toggles mute. The table menu can silence an individual player or leave voice entirely. Leaving the table releases the microphone. WebRTC uses one audio connection per pair, with relay-only ICE in production. Audio requests mono Opus at 12 kbps with 60 ms packets (when supported) and discontinuous transmission during silence. Convex stores short-lived signaling data and usage totals. It does not record audio.

Set these secrets on the **Convex deployment** before enabling production calls. Keep them out of Vite.

| Variable | Value |
|---|---|
| `TURN_KEY_ID`, `TURN_KEY_API_TOKEN` | Cloudflare [TURN key ID and secret](https://developers.cloudflare.com/realtime/turn/generate-credentials/) for temporary credentials |
| `CF_ACCOUNT_ID`, `CF_ANALYTICS_TOKEN` | Same Cloudflare account and token with Account Analytics read permission for [TURN analytics](https://developers.cloudflare.com/realtime/turn/analytics/) |
| `VOICE_CYCLE_DAY` | Optional day of month in UTC matching the account cycle, default 1. Short months use their last day if needed. |

Verify the connection with `pnpm exec convex run --deployment lblabs:canastra-85012:prod voiceUsage:refresh` after setting the variables. The app checks account-wide TURN egress on entry and roughly every minute during calls. At 900 decimal GB it warns in Convex logs. At 950 GB it blocks entry, ends calls and requests revocation of active credentials. The first request in a new cycle fetches fresh usage. Missing configuration or stale measurements prevent calls. Credentials expire after four hours. A connection failure triggers one automatic retry per minute.

Use a dedicated account or budget separately for other Realtime services. [The free allowance](https://developers.cloudflare.com/realtime/sfu/platform/pricing/) is shared with SFU and the check only measures TURN. Analytics and revocations can lag, so this application limit cannot guarantee a zero bill.

For local testing, run the local Convex backend and set `node scripts/convex-local.mjs env set VOICE_LOCAL true`. This allows direct connections on localhost without Cloudflare. Use `TEST_LOCAL_VOICE=1 pnpm e2e e2e/voice.spec.ts` on an isolated local deployment. The test uses simulated microphones, temporarily blocks all local calls and resets the local counter.
