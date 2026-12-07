# Canastra — Design

Date: 2026-12-05
Status: approved by Lucas (architecture, stack, UI reference, free bot)

## 1. Goal

Online, mobile-first web game of Canastra (Brazilian rules) for 4 players in 2 teams. Empty seats can be filled with 1–3 bots. Main audience: elderly players, so legibility and simple interaction beat feature count.

Non-goals for v1: offline/solo mode, chat, voice/video (planned as M8), rankings, accounts with password, difficulty levels, LLM-based bot.

Hard constraints:

- Free to run (Convex free plan, free static hosting). No API keys, no paid services.
- Fair: no client ever receives hidden information (other hands, stock order). Bots get the same view as a human.
- Code, identifiers, comments and commits in English. User-facing copy in Brazilian Portuguese.

## 2. Rules

`REGRAS.md` (Portuguese) is the authoritative rules spec. The engine implements it exactly. Decision taken on the one open point: a `2` moved into its natural position (same suit, rank 2 slot) stops being a wild, so the meld can become clean.

### Glossary (PT → code)

| Portuguese                    | Code                            |
| ----------------------------- | ------------------------------- |
| monte                         | `stock`                         |
| lixo                          | `discardPile`                   |
| jogo / sequência              | `meld`                          |
| jogo limpo / sujo             | `clean` / `dirty` meld          |
| canastra limpa / suja         | `cleanCanasta` / `dirtyCanasta` |
| coringa (2), coringão (Joker) | `wild` (`two`, `joker`)         |
| bater                         | `goOut`                         |
| abrir o jogo                  | `open` (team has opened)        |
| mínimo de abertura            | `openingMinimum`                |
| lixo travado                  | `discardPileLocked`             |
| dupla                         | `team`                          |
| rodada / partida              | `round` / `game`                |
| vez                           | `turn`                          |

## 3. Stack

| Layer       | Choice                                                                                    |
| ----------- | ----------------------------------------------------------------------------------------- |
| Frontend    | React 19, Vite, TypeScript (strict)                                                       |
| Styling     | Tailwind CSS v4 with project tokens                                                       |
| Animation   | Motion (respects `prefers-reduced-motion`)                                                |
| Routing     | React Router (library mode)                                                               |
| Backend     | Convex (queries, mutations, scheduler)                                                    |
| Auth        | Convex Auth, Anonymous provider + display name                                            |
| Presence    | `@convex-dev/presence` component                                                          |
| PWA         | `vite-plugin-pwa` (Workbox `generateSW`, auto update)                                     |
| Tests       | Vitest + fast-check (engine, bot), `convex-test` (backend), Playwright (e2e, screenshots) |
| Lint/format | Biome                                                                                     |
| CI          | GitHub Actions: typecheck, lint, test                                                     |
| Hosting     | Vercel or Cloudflare Pages (static) + Convex cloud                                        |

## 4. Architecture

Functional core, imperative shell.

```
engine/   Pure rules. Types, deck, meld validation, scoring, turn state machine,
          applyAction, projectView. No I/O, no Convex, no React.
bot/      Pure AI. chooseAction(view, memory) -> Action. Depends only on engine.
sim/      Node CLI. Runs bot-vs-bot games for tuning and regression.
convex/   Thin shell. Auth, rooms, load/persist game state, call engine,
          schedule bot turns, presence/absence handling.
src/      React app.
  app/        providers, router
  features/   home, room, table, hand, round-summary
  ui/         design system primitives (Button, PlayingCard, Avatar, ...)
  i18n/       pt-BR strings (single source for user copy)
  lib/        hooks and helpers
docs/     specs, plans, glossary
```

Dependency direction: `src` → `convex/_generated` + `engine`; `convex` → `engine` + `bot`; `bot` → `engine`; `engine` → nothing.

## 5. Engine

### 5.1 Cards

- 106 cards: 2 × 52 + 2 jokers. Each card has a stable id, e.g. `H7a`, `H7b`, `JK1`, `JK2`.
- `Card = { id, rank, suit }` with `rank ∈ A,2..10,J,Q,K,JOKER` and `suit ∈ S,H,D,C` (`null` for jokers).
- Point values per `REGRAS.md` §3.1, in one table.

### 5.2 Melds

- A meld is a same-suit run of ≥3 cards stored as ordered slots, low to high. Each slot holds a card and the position it represents (1..14, where Ace can be 1 or 14, no wrap).
- A slot is wild when the card is a joker, or a `2` not sitting at position 2 of its own suit.
- Valid: ≥3 cards, ≤1 wild slot, ≥2 natural cards, contiguous positions, all naturals match the meld suit.
- Kind: `clean` (0 wilds) / `dirty` (1 wild); canasta when ≥7 cards. Bonus +500 clean, +250 dirty, added to card values.
- Moving a wild: only inside a dirty meld, result must stay valid; wild never returns to hand or moves to another meld.
- A wild that fills no gap goes on the high end, except a same-suit 2, which goes on the low end (next to its natural slot) so the card that fills that slot later cleans the meld.
- A dirty canasta (7+ cards with a wild) stays dirty: extensions are arranged with `keepDirty`, so a same-suit 2 keeps acting as a wild instead of turning natural.

### 5.3 State

```ts
GameState {
  version: number            // bumps on every applied action
  seed: string               // shuffle seed (server-only)
  seats: [Seat, Seat, Seat, Seat]   // teams: seats 0+2 = team A, 1+3 = team B
  scores: { A: number, B: number }
  round: RoundState
  status: "playing" | "roundOver" | "gameOver"
}
RoundState {
  number, dealer, turnSeat
  phase: "draw" | "play"      // within a turn
  isFirstTurn: boolean        // enables the one-time redraw (REGRAS §5.1)
  stock: Card[]               // order hidden
  discardPile: Card[]
  hands: Record<Seat, Card[]>
  melds: { A: Meld[], B: Meld[] }
  opened: { A: boolean, B: boolean }
  openingMinimum: { A: 80|100|120, B: ... }   // fixed at round start
  log: PublicEvent[]          // what everyone saw (draws are "drew 1", discards visible)
}
```

### 5.4 Actions

```ts
type Action =
  | { type: "drawFromStock" }
  | { type: "redrawFirstCard" } // first turn only: discard drawn card, draw again
  | { type: "takeDiscardPile"; plays: Play[] } // plays must use the top card in a clean meld;
  // if team not opened, plays must reach the minimum
  // that meld (round.pileMeldId) can't take a wild until the turn ends
  | { type: "commitTurn"; plays: Play[]; discard: CardId | null }; // null only when going out

type Play =
  | { type: "newMeld"; cards: CardId[] }
  | { type: "extendMeld"; meldId; cards: CardId[] }
  | { type: "moveWild"; meldId; toPosition: number };
```

`applyAction(state, seat, action) → { ok: true, state, events } | { ok: false, error: RuleError }`.
`RuleError` is a typed code plus data (e.g. `{ code: "OPENING_MINIMUM_NOT_MET", needed: 80, got: 65 }`); the UI maps codes to Portuguese copy.

Rules enforced on `commitTurn`: plays valid in order, opening minimum if not opened, hand never empty unless team has a clean canasta (then it is `goOut`), discard required unless going out. Round end on go-out, or when a player whose turn starts with the stock empty sends `endRound` instead of taking the pile. Scoring per `REGRAS.md` §8.

### 5.5 Views

`projectView(state, seat)` returns: own hand, card counts of others, both teams' melds, discard pile, stock count, scores, turn info, opening minimums, public log. Never the stock order or other hands. Both the UI and the bot consume only this.

### 5.6 Determinism

Shuffle uses a seeded PRNG; seed generated server-side with crypto randomness. Same seed + same actions = same game (replay, debugging, tests).

## 6. Backend (Convex)

Tables:

- `users` (Convex Auth) + `profiles { userId, name }`
- `rooms { code, hostUserId, seats: [SeatSlot ×4], status: "lobby" | "playing" | "finished", gameId? }`
  `SeatSlot = { kind: "empty" } | { kind: "human", userId } | { kind: "bot" }`
- `games { roomId, state: GameState, version }` — full state; never returned to clients.
- `gameActions { gameId, seq, seat, action, at }` — append-only log.

Public functions: `rooms.create`, `rooms.join(code)`, `rooms.setSeat`, `rooms.addBot`, `rooms.removeBot`, `rooms.start`, `games.view(gameId)` (query → `projectView`), `games.act(gameId, expectedVersion, action)`.

`games.act`: auth → resolve caller seat → check `expectedVersion` → `applyAction` → persist + log → if next seat is a bot or an absent human, `scheduler.runAfter(~1500ms, internal.bots.takeTurn, { gameId, seat, version })`.
Bot turns re-check `version` so stale schedules are no-ops.

Absence: presence heartbeat from clients. When a human's turn starts, schedule a check at +60s; if still their turn and they are offline, a bot plays that turn. When they come back, they play their own turns again.

## 7. Bot

Rule-based with search, no ML, runs inside a Convex mutation in milliseconds.

- Generate candidate plans for the turn: draw source (stock vs discard pile), sets of melds/extensions/wild moves, discard choice.
- Score each resulting position: table points, canasta bonuses, progress toward a clean canasta, points left in hand, go-out availability, and discard risk (probability the card lets the opponent take the pile; locked cards = zero risk).
- Memory from the public log: cards each player took from the discard pile and discarded.
- Discard risk: counts visible copies (own hand, every meld, discard pile) and the cards the next player is known to hold (picked up from the pile) to estimate the chance a discard lets them take the pile.
- Safe discards (2, joker, black 3 lock the pile) are kept in reserve and spent when every other discard is risky, not at the start of the round.
- A finished clean canasta is not grown: cards that would only extend it are kept to start a separate meld (a second clean canasta is worth +500), unless it's late in the round or extending lets the bot go out.
- The team always keeps at least one clean meld on the table (REGRAS §4.1).
- A run in hand that is one or two cards short of joining a team meld of the same suit into a canasta (7+) is held, waiting for the gap, instead of being laid as a separate meld (melds never merge). Late in the round it is laid anyway.
- Opening: before the team opens, the bot keeps its melds in hand and waits to open by taking the discard pile. It opens from hand only late in the round (stock ≤ 15) or when the other team already has a clean canasta. This beat the open-as-soon-as-possible version in 64.8% of 400 simulated games.
- Go-out policy: go out when it wins the round by a margin; hold when the opponent has no clean canasta and holding is safe.
- Tuning loop in `sim/`: thousands of bot-vs-bot games; each new version must beat the previous one and a greedy baseline.

## 8. Frontend

### 8.1 Screens

1. Home: enter name (remembered), "Criar mesa", "Entrar com código".
2. Room: 4 seats around a table diagram, share link (WhatsApp) + 4-letter code, "Adicionar robô" per empty seat, host starts.
3. Table (portrait, see 8.2).
4. Round summary: per team breakdown (table, bonuses, go-out, hand deduction), totals, "Próxima rodada".
5. Game over.
6. Install guide (PWA): Android button triggering `beforeinstallprompt`; iOS illustrated steps.

### 8.2 Table layout (portrait)

Reference: the screenshot provided by Lucas (genre-standard layout), reworked after playtesting so teams and turns read at a glance. Visual design is original.

- Two team panels: "Eles" on top (red) and "Nós" below (blue). Each header shows the score and a chip per player (name, card count). Melds sit inside their team's panel, so ownership is never ambiguous. Panels size from their content, so an empty side yields space.
- Center strip between the panels: menu, stock (with count), turn banner ("SUA VEZ" or "Vez de José" plus the last public event), discard pile (with count and a lock badge when the top is a 2, joker or black 3).
- The active player's chip turns yellow and reads "jogando"; on my turn the hand gets a yellow frame.
- Bots are numbered ("Robô 1", "Robô 2") so turn messages name a specific seat.
- Melds: overlapping cards showing the corner index; last card fully visible; ribbon "LIMPA"/"SUJA" when canasta.
- Hand: bottom, up to 2 rows, auto-sorted by suit and run. Selected cards lift and turn blue.
- Classic 2-color deck by default; 4-color deck in settings.

### 8.3 Interaction

Tap targets instead of an action bar (no drag, which is hard for older hands):

- Draw: tap the stock. Take the pile: tap the discard pile, build a clean meld with its top card, then "Pegar o lixo".
- Discard: select one card, tap the discard pile.
- Lay down: select 3+ cards, tap "+ Novo jogo" in our panel. Add to a meld: select cards, tap one of our melds (they get a white outline while cards are selected).
- A one-line hint says what to do next; the footer only shows buttons that apply right now (Desfazer, Cancelar, Pegar o lixo, Bater, Trocar a carta comprada). Going out asks for confirmation.
- Plays are staged locally (validated by the engine in the browser) and sent once per turn.
- The discard pile shows a verdict as soon as someone discards: "Encaixa", "Faltam N" (fits but the opening minimum isn't reachable) or "Não encaixa". Tapping a pile that fits pre-stages a legal take the player can confirm or undo.
- The hand can be rearranged by dragging (also off-turn). Adjacent cards that form a valid run in the player's order are marked with a shared color and listed with their points ("Na mão: 30 pts · 40 pts", plus the opening total while the team hasn't opened). Where the player puts a 2, joker or ace decides which meld it counts for. "Organizar" restores the automatic order.
- Cards added to any meld (by anyone) slide in and keep a yellow outline for ~1.5s; with reduced motion only the outline shows. Melds already on the table when it opens don't animate.
- The card just drawn from the stock is marked "nova" and shown in the center ("Você comprou").

### 8.4 Accessibility targets

Body text ≥18px; card corner index ≥22px in hand; touch targets ≥48px; WCAG AA contrast; no time pressure on the active human; sound + vibration on "your turn"; plain-language errors from `RuleError` codes.

## 9. PWA

Manifest (name, short name, theme colors, 192/512 + maskable icons, `display: standalone`, portrait), service worker caching the app shell with auto update, Wake Lock during a game, "Sem internet" banner when offline (gameplay needs network).

## 10. Testing

- Engine: TDD. Unit tests per rule in `REGRAS.md`, scenario tests for scoring examples, fast-check properties (106 cards conserved, versions monotonic, views never leak hidden cards).
- Bot: legality (never returns an invalid action across thousands of simulated games), win rate vs baseline.
- Backend: `convex-test` for room flow, act/version checks, bot scheduling.
- UI: Playwright e2e for a full round with 1 human + 3 bots; screenshots at 390×844 and 360×780.

## 11. Milestones

1. Table UI prototype with mock data (validate sizes on a real phone).
2. Engine (TDD).
3. Bot + simulator.
4. Convex backend: auth, rooms, game actions, bot scheduling, presence.
5. Wire UI to backend; round summary; game over.
6. PWA + install guide + polish.
7. Deploy (Convex prod + static hosting).
8. Voice (then optional video) at the table: WebRTC, signaling through Convex, media through Cloudflare Realtime (SFU + TURN, 1,000 GB/month free). Voice on by default, video opt-in with low resolution to save mobile data. Seat avatars become the video tiles.
