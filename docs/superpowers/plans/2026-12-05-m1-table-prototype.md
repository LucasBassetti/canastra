# M1 — Table UI Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static, portrait game table rendered from mock data so card, meld and hand sizes can be validated on a real phone before any game logic exists.

**Architecture:** Real, reusable UI components (`PlayingCard`, `MeldView`, `HandView`, `SeatBadge`, `PileView`, `ActionBar`, `TableScreen`) fed by a mock `TableViewModel`. Card primitives (`Card`, ids, deck) live in `engine/cards.ts` because later milestones reuse them. No Convex calls in this milestone; the ping screen is removed.

**Tech Stack:** React 19, Vite 8, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), Vitest, Playwright (screenshots).

**Spec:** `docs/superpowers/specs/2026-12-05-canastra-design.md` (§5.1, §8.2, §8.4)

## Global Constraints

- Code, identifiers, comments in English. All user-facing copy in pt-BR via `src/i18n/pt-BR.ts`.
- Portrait layout first; target widths 390×844 and 360×780.
- Body text ≥18px; hand card corner index ≥22px; touch targets ≥48px; WCAG AA contrast.
- Tap-only interaction, no drag.
- Original visual design (no assets copied from the reference app). Classic 2-color deck by default.

## File Structure

```
engine/cards.ts            Card, Suit, Rank types; card ids; createDeck(); cardPoints()
engine/cards.test.ts       deck has 108 unique cards; points table
src/i18n/pt-BR.ts          user copy
src/ui/PlayingCard.tsx     one card: face (corner index + center pip) or back; sizes sm/md/lg; selected state
src/features/table/types.ts        TableViewModel (UI-facing shape, mirrors future projectView)
src/features/table/mockTable.ts    mock TableViewModel close to the reference screenshot
src/features/table/MeldView.tsx    overlapping run, ribbon LIMPA/SUJA when canasta
src/features/table/TeamMelds.tsx   wrapping list of melds + score chip for one team
src/features/table/HandView.tsx    sorted hand, up to 2 rows, tap to select
src/features/table/PileView.tsx    stock (count) + discard pile (LIXO, lock badge)
src/features/table/SeatBadge.tsx   avatar initial/bot icon, team color, active ring, card count
src/features/table/ActionBar.tsx   big labelled buttons + hint line
src/features/table/TableScreen.tsx composes the table
src/App.tsx                renders TableScreen with mock data
src/index.css              Tailwind import + theme tokens
e2e/table.spec.ts          Playwright screenshot at 390×844 and 360×780
```

### Task 1: Card primitives (engine)

**Produces:** `type Suit = "S"|"H"|"D"|"C"`, `type Rank = "A"|"2"|…|"10"|"J"|"Q"|"K"|"JOKER"`, `type Card = { id: CardId; rank: Rank; suit: Suit | null }`, `createDeck(): Card[]` (108 cards, ids like `H7a`/`H7b`, `JK1..JK4`), `cardPoints(card): number`, `isRed(card)`.

- [ ] Write failing tests: deck length 108, ids unique, 4 jokers, 8 twos; `cardPoints` for 3,7,8,K,2,A,JOKER = 5,5,10,10,10,15,20.
- [ ] Run `pnpm test` — FAIL.
- [ ] Implement `engine/cards.ts`.
- [ ] Run `pnpm test` — PASS.

### Task 2: Tailwind + tokens + i18n

- [ ] `pnpm add -D tailwindcss @tailwindcss/vite`; add plugin to `vite.config.ts`.
- [ ] `src/index.css`: `@import "tailwindcss";` + `@theme` tokens: felt colors, team colors (us blue, them red), card face/ink colors, radii; base font-size 18px.
- [ ] `src/i18n/pt-BR.ts` with table strings (Nós, Eles, LIXO, LIMPA, SUJA, Sua vez, Comprar, Pegar lixo, Baixar, Descartar, Desfazer, hints).
- [ ] `pnpm typecheck` passes.

### Task 3: PlayingCard

- [ ] Component with props `{ card: Card | null (back), size: "sm"|"md"|"lg", selected?, dimmed? }`. Corner index top-left (rank over suit), large pip bottom-right on full cards; jokers show "★" + "CORINGA"-style label from i18n; back uses an original pattern.
- [ ] Sizes chosen so `lg` (hand) corner index ≥22px.

### Task 4: Melds, piles, seats, hand, action bar

- [ ] `MeldView`: overlap so each non-last card shows only its corner; last card full; ribbon when ≥7 cards.
- [ ] `TeamMelds`: flex-wrap of melds with gap; score chip.
- [ ] `PileView`: stock back with count badge; discard pile top card; "LIXO" label; lock badge when top is 2/joker/black 3.
- [ ] `SeatBadge`: circle with initial or bot icon, team color ring, active state, card count.
- [ ] `HandView`: sort by suit then rank; wrap into ≤2 rows; tap toggles selection (selected lifts).
- [ ] `ActionBar`: hint line + buttons ≥48px tall.

### Task 5: TableScreen + mock data

- [ ] `TableViewModel` type and `mockTable` (15-card hand, opponents with 2 dirty canastas + runs, us with a few runs, discard pile top 4♣, stock 8).
- [ ] `TableScreen` grid: top seat → their melds → left/right seats → center piles → our melds → self seat + hand → action bar. Full height `100dvh`, safe-area padding.
- [ ] `App.tsx` renders `TableScreen`; remove ping usage from the UI (keep convex files until M4 replaces the schema).

### Task 6: Screenshots

- [ ] Add Playwright; `e2e/table.spec.ts` opens the dev server and saves screenshots at 390×844 and 360×780 into `.context/`.
- [ ] Review screenshots against §8.4 targets; fix overflow/legibility issues.
