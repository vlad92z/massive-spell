# Massive Spell: Arcane Arena

A single-player roguelite card game. Explore Greenwood, draft three Disciplines before each encounter, and play runes on a board shared with the opponent. Wins can upgrade the roster you bring to later encounters.

## Quick start

Use Node.js 20.19+ on the Node 20 line pinned in [`.node-version`](.node-version). Vite also supports Node 22.12+.

```bash
npm ci
npm run dev
```

Open the local URL printed by Vite and select **Quick Play**. The main menu exposes its actions on tablet and desktop widths (768 px and up).

| Route | What it opens |
| --- | --- |
| `/` | Main menu and audio settings |
| `/quick-play` | Draft three Disciplines and play an AI match, or continue an unfinished game. |
| `/solo` | Adventure. Start a run or continue a valid local save. |
| `/arena` | Read-only encounter catalogue showing enemy health, rosters, draft rules, and loot. |

The app uses React, TypeScript, Vite, Tailwind, Framer Motion, and Zustand for shared UI state.

## Play Adventure

1. Travel from camp to an encounter. Both sides start each match at full health. Draft three Disciplines for a 15-card deck. Picks are exclusive to one side, and some opponents force or block specific Disciplines.
2. Start with five cards each. The first player gets 3 Focus on the opening turn. Every subsequent turn has a base of 5 Focus. Spend 1 Focus to draw or 2 Focus to play a Rune on the shared 4×4 board. Blue borders mark your runes and orange borders mark the opponent's. Keep your hand between turns. Draws beyond six cards go to discard.
3. End your turn to resolve end-of-turn Passives and attack with your total board Power, starting on the first turn. Damage spends the defender's Shield before Health. Your Focus resets to 5 after the attack. An unresolved Adventure match ends in defeat after 40 rounds.
4. After a normal win, swap one reward for a card of the same Discipline or skip. Clear Goblin, Witch, and Shade, then explore a new tile to reveal Golem Lord. Defeating Golem Lord completes the run.

**Continue Run** restores the map, an unfinished draft, an active match including Focus, mandatory targets and combat log, or an unfinished reward choice. Schema 43 saves resume with 5 Focus per side.

## Development checks

```bash
npm run build
npm run lint
npx vitest run
```

See the [architecture guide](docs/architecture.md#verification) for the focused Adventure suite and the full-suite baseline. Disable local Mixpanel tracking with `VITE_MIXPANEL_TOKEN=skip` in `.env.local`. Tracking initializes in [`src/main.tsx`](src/main.tsx).

## Project documentation

| Document | Use it for |
| --- | --- |
| [Project instructions](Agents.md) | Code placement, state boundaries, and UI conventions |
| [Glossary](GLOSSARY.md) | Gameplay terminology |
| [Architecture](docs/architecture.md) | Entry points, state ownership, catalogues, and verification |
| [Shared-board combat](docs/prd-9-shared-board-combat.md) | Current rules, design trade-offs, and the Stage 10 playtest plan |
| [Greenwood navigation](docs/prd-7-solo-map-navigation.md) | Tile topology, movement, and encounter progression |
| [Changelog](docs/change-log.md) | Historical changes |

## Deployment

Cloudflare Pages serves `dist/` after `npm run build`. Configuration lives in [`wrangler.toml`](wrangler.toml), [`.node-version`](.node-version), and [`public/_headers`](public/_headers). [`public/_redirects`](public/_redirects) supplies the SPA fallback for direct links to Adventure and Arena.

For a manual deployment from an authenticated Wrangler session, run `npx wrangler pages deploy dist --project-name=necromancer-web`.
