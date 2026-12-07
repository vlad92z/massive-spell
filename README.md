# Massive Spell: Arcane Arena

A single-player roguelite rune-casting game. Travel through Greenwood, build a rune deck, fill a spell wall, defeat encounters, and choose rewards after each non-boss victory.

## Tech stack

- React 19 + TypeScript 5.9 (strict mode)
- Vite 7
- Zustand 5 for serializable global state
- Framer Motion 12
- React Router 7
- Tailwind CSS 4 through `@tailwindcss/vite`
- Vitest 4

## Quick start

Prerequisites: Node.js 20 (see `.node-version`) and npm.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build
npm run lint
npx vitest run
npm run preview
```

There is intentionally no `npm run test` script; run Vitest with `npx vitest run`.

## Gameplay

### Adventure

- Explore Greenwood and face Goblin, Witch, and Shade before discovering Golem Lord. Start every encounter at full health.
- Draft three of your character’s six Disciplines. A picked Discipline is exclusive to that side. Each contributes five cards to the match deck.
- After a normal victory, choose an offered card and replace one from the same Discipline, or skip. Enemy encounters can supply their own draft restrictions and loot pools.
- **Continue Run** restores map progress, an unfinished draft, a match and its combat log, or an unfinished reward swap. Schema 43 starts fresh after older saves.

### Combat

- Play on one shared 4×4 board. Blue borders indicate your cards and orange borders indicate the opponent’s. Each occupied square shows artwork and overlays for Power and any Shield.
- Start with two cards and take one draw at the start of each turn. Keep the hand between turns and discard cards drawn over the six-card limit. Drawing from an empty deck reshuffles the discard pile.
- Play freely during your turn. Consume replaces an eligible rune and absorbs its Power. Cast may require a mandatory target. Passives can trigger at the start or end of turn, or as Overload when a rune is removed by destruction, Consume, or shield break.
- After end-turn Passives, total friendly Power attacks the opponent. Shields absorb damage in row order, and excess damage hits health. The first attack is skipped. Defeat the enemy before the 40-round Adventure limit.
- The public combat log records effects and removals in resolution order. The opponent’s hand is shown as a count.

### Arena catalogue

- Arena displays the encounters, Discipline restrictions, and possible rewards. It does not change Adventure progress.

## Project structure

```
src/
├── assets/                 # Art, fonts, sounds, and stat icons
├── components/             # Reusable UI and overlays
├── features/               # Arena catalogue plus map, combat, hand, and reward UI
├── hooks/                  # Zustand selectors/actions and audio hooks
├── routes/                 # Main menu, Adventure, and Arena entry screens
├── state/stores/           # Run, map, board, combat, UI, artefact, gameplay stores
├── styles/                 # Shared pixel theme and TypeScript style tokens
├── systems/                # Cross-store orchestration and analytics
├── types/                  # Serializable game and artefact types
├── utils/                  # Pure rules, catalogues, effects, persistence, map logic
├── App.tsx
└── main.tsx
```

`App.tsx` exposes `/` for the main menu, `/solo` for Adventure, and `/arena` for the read-only enemy catalogue. Unknown routes redirect to `/`.

## Architecture

- `adventureSession.ts` owns the serializable Adventure session. Each command advances the map, draft, combat, or reward and saves the resulting random position alongside it.
- `sharedCombat.ts`, `sharedCombatEffects.ts`, and `disciplineDraft.ts` implement pure rules. `sharedCombatCatalog.ts` defines card content. `monsterCatalog.ts` and `regionCatalog.ts` define encounters and exploration.
- `SharedAdventureView.tsx` selects the active screen. `SharedCombatView.tsx` renders the shared board and hand, and `CombatLog.tsx` renders public events.
- `soloPersistence.ts` reads and writes schema 43. Focus, sound playback, and overlays stay in the UI.

## Styling and accessibility

`src/index.css` imports Tailwind and the shared pixel theme:

```css
@import 'tailwindcss';
@import './styles/pixel-theme.css';
```

Use `src/styles/pixel-theme.css` for shared pixel palette, panels, buttons, and focus treatment; use Tailwind utilities for local layout. `src/index.css` defines `.font-pixel` for pixel display text.

Keyboard selection must update real DOM focus as well as visible active state. Modal overlays own keyboard input while open: dialog semantics, initial focus, Tab trapping, Escape/close behaviour, and focus restoration to the invoking control. Keep DOM refs local to components and close transient overlays before navigation.

## Deployment (Cloudflare Pages)

Connect the repository to Cloudflare Pages with:

- Framework: Vite
- Build command: `npm run build`
- Output directory: `dist`
- Node.js: 20

For a manual deployment:

```bash
npm install -g wrangler
wrangler login
npm run build
wrangler pages deploy dist --project-name=necromancer-web
```

Deployment configuration is in `wrangler.toml`, `.node-version`, `public/_headers`, and `public/_redirects`.

## Analytics

Mixpanel initializes from `src/main.tsx` through `src/utils/mixpanel.ts`. Set `VITE_MIXPANEL_TOKEN=skip` in `.env.local` to disable it locally. Use the exported helpers for product events:

```ts
import { identify, trackEvent } from './utils/mixpanel'

trackEvent('game_started', { mode: 'solo' })
identify('player-1234')
```

## Contributing

- Keep TypeScript strict and import types with `import type`.
- Prefer focused changes that follow existing component, hook, store, and utility patterns.
- Keep rules out of React components, preserve serializable state, and retain the shared pixel UI primitives.
- Preserve DOM-focus and modal-ownership behaviour when changing interactive UI.
- Add focused tests for changes to initialization, combat, turns, rewards, map flow, or persistence.
- Read `Agents.md` for the full project guidance.
