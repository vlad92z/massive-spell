# Working on Massive Spell

Adventure at `/solo` is the playable shared-board game. Arena at `/arena` is a read-only enemy catalogue. Start with the [architecture guide](docs/architecture.md) to find the live code path, the [combat PRD](docs/prd-9-shared-board-combat.md) for rules, and the [glossary](GLOSSARY.md) for naming.

## Code and state

- Use React with strict TypeScript. Match local component patterns, prefer named exports, and use `import type` for type-only imports.
- Keep game rules and catalogues in `src/utils/`, serializable types in `src/types/`, feature UI in `src/features/`, and reusable UI in `src/components/`.
- Use the shared pixel theme and existing Tailwind patterns. The combat board uses square artwork, blue or orange ownership borders, and Power and Shield overlays.
- Advance live play through `AdventureSession` and shared combat commands. The opponent uses the same legal commands as the player. Keep the session and random position serializable and commit them together.
- Keep focus, timers, animation, and audio playback in components. On resume, render the saved state and existing log. Send analytics for new transitions.
- For card and opponent changes, use the shared combat catalogue and enemy `sharedCombat` configuration. The older wall-based engine and fixtures remain in the repo. Check the active route before choosing which code to edit.
- Preserve schema 43 resume behavior across drafts, mandatory targets, and reward confirmation. Review save validation and the version when changing serialized data.

## Input and verification

- Move real DOM focus with keyboard selection. Let mandatory targeting own combat input until it resolves.
- Give modal dialogs initial focus, a Tab loop, and focus restoration when they close. Keep DOM references local.
- Check the focused tests for the changed path, build, and lint. See [verification](docs/architecture.md#verification) for the full-suite baseline and manual resume checks.
