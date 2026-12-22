# Massive Spell: Arcane Arena

A single-player roguelite card game. Explore Greenwood, draft three Disciplines before each encounter, and play runes on a board shared with the opponent. Wins can upgrade the roster you bring to later encounters.

## Quick start

Use Node.js 20.19+ on the Node 20 line pinned in [`.node-version`](.node-version). Vite also supports Node 22.12+.

```bash
npm ci
npm run dev
```

Open the local URL printed by Vite and select **Quick Play**.

| Route | What it opens |
| --- | --- |
| `/` | Main menu and audio settings |
| `/quick-play` | Draft three Disciplines and play an AI match, or continue an unfinished game. |
| `/solo` | Adventure. Start a run or continue a valid local save. |
| `/arena` | Read-only rune library and encounter catalogue with rosters, draft rules, and loot. |

The app uses React, TypeScript, Vite, Tailwind, Framer Motion, and Zustand for shared UI state.

## Play a match

1. Draft three Disciplines for a 15-rune deck. Picks are exclusive to one side.
2. Each side starts with three runes. Draw one at the start of your turn, then play one rune. The turn advances after any required targets and end-of-turn effects resolve. Some runes draw extra cards.
3. Compare each side’s total Power in each row and column. Each line with a strict lead gives one point. The first side to control five lines wins.
4. If you have no legal play, you pass. If both sides pass without changing the board, the higher score wins. The higher score also wins at the 40-round limit. Equal scores at either ending are a draw.

Adventure uses the same match rules. Travel to an encounter to draft, then win matches to advance through Greenwood. Continue restores your active match and any unfinished target selection. Matches saved under the previous rules finish under those rules.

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
| [Shared-board combat](docs/prd-9-shared-board-combat.md) | Previous health-based combat and the Stage 10 playtest plan |
| [Greenwood navigation](docs/prd-7-solo-map-navigation.md) | Tile topology, movement, and encounter progression |
| [Changelog](docs/change-log.md) | Historical changes |

## Deployment

Cloudflare Pages serves `dist/` after `npm run build`. Configuration lives in [`wrangler.toml`](wrangler.toml), [`.node-version`](.node-version), and [`public/_headers`](public/_headers). [`public/_redirects`](public/_redirects) supplies the SPA fallback for direct links to Adventure and Arena.

For a manual deployment from an authenticated Wrangler session, run `npx wrangler pages deploy dist --project-name=necromancer-web`.
