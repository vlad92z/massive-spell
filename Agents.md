# Copilot Instructions for Massive Spell: Arcane Arena

## Project Overview

**Massive Spell: Arcane Arena** is a single-player roguelite rune-casting game. Adventure takes players through Greenwood, where they draft Disciplines, play cards onto a shared board, and upgrade their roster between encounters. Arena is a read-only encounter catalogue.

## Tech Stack

- React 19 + TypeScript strict mode.
- Vite 7.
- Zustand 5 for global state.
- Framer Motion 12 for animation.
- Tailwind CSS 4 where practical; inline style objects are acceptable for existing local patterns.

## File Placement

- `src/components/`: reusable UI such as rune cells, buttons, overlays, settings, artefact rows.
- `src/features/gameplay/components/`: Adventure map, Discipline draft, shared board, hand tray, combat log, and reward modal.
- `src/hooks/`: selector/action hooks and audio hooks.
- `src/state/stores/`: Zustand stores for shared UI preferences and earlier combat fixtures.
- `src/systems/`: cross-store orchestration and analytics only.
- `src/types/`: serializable game and artefact types.
- `src/utils/`: pure game logic such as initialization, combat resolution, effect resolution, deck drafting, persistence, tooltip data.

## Combat

- Adventure starts from `SoloStartScreen.tsx`. `SharedAdventureView.tsx` coordinates the map, draft, match, and reward views. `SharedCombatView.tsx` draws a shared square grid with artwork, blue or orange ownership borders, and Power and Shield overlays.
- Each participant drafts three of six Disciplines to build a 15-card deck. The enemy can force or block picks and supply its own rewards.
- Both sides start at full health with two cards. Each turn draws once, resolves start Passives, allows free card plays, resolves end Passives, then attacks with total board Power. Opening attack protection, board size, and round limits live in match rules.
- A card definition supports optional Consume, Cast, and Passive effects. Resolve mandatory targeting in combat state. Resolve Overloads immediately before sibling queued Overloads continue. Keep log output public and hand contents private.

## State Rules

- Global game state must remain serializable.
- Do not store DOM refs, class instances, timers, closures, or non-serializable values in Zustand.
- Keep game rules in `src/utils/`, not React components.
- Commit each Adventure command and its updated random state together. Keep presentation playback, focus, and analytics out of hydration.
- Schema 43 persists the map, draft, match, pending targets, combat log, and reward choice. Old saves are invalidated.

## Coding Rules

- Match existing component/hook/store patterns before introducing new structure.
- Use named exports for components, hooks, and utilities unless a file already establishes a default export.
- Import types with `import type`.
- Prefer small focused changes.
- Add abstractions only when they remove real duplication or match existing architecture.
- Do not add new libraries without explicit approval.
- Do not add routes for future modes unless explicitly requested.

## Keyboard and Overlay Rules

- Keyboard selection state belongs to the owning component. It must mirror DOM focus: arrow-key navigation both updates visual active state and calls `.focus()` on the selected control.
- Do not store DOM refs or previous-focus targets in Zustand. Keep them in component refs.
- A modal overlay owns keyboard input while open. Use `role="dialog"`, `aria-modal="true"`, initial focus, Tab trapping, and focus restoration to its invoking control on close.
- Use explicit open/close UI-store actions when the intended visibility is known; do not use a toggle for close or navigation flows.
- Close transient overlays before leaving a view. This prevents global overlay state leaking into a later route or remounted screen.

## Testing

Cover legal draft completion, card zones, effect order, attack resolution, reward swaps, and save/restore. Run `npm run build`, `npm run lint`, and `npx vitest run`.
