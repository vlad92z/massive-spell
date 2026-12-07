# Adventure architecture

[Shared-board combat](prd-9-shared-board-combat.md) defines the game rules. [Greenwood navigation](prd-7-solo-map-navigation.md) defines the map. This guide identifies the code that implements them.

## State ownership

| State | Owner | Persistence |
| --- | --- | --- |
| Run, draft, match, random position, and reward choice | [`AdventureSession`](../src/utils/adventureSession.ts), held by [`SharedAdventureView`](../src/features/gameplay/components/SharedAdventureView.tsx) | Schema 44 in browser localStorage through [`soloPersistence.ts`](../src/utils/soloPersistence.ts) |
| Audio preferences and shared menu UI | [`uiStore.ts`](../src/state/stores/uiStore.ts), read through [`useUIState.ts`](../src/hooks/useUIState.ts) | Volume and mute preference have their own keys |
| DOM focus, hand selection, map animation, rules visibility, and log playback position | The component displaying them | Component-local |

[`SoloStartScreen.tsx`](../src/routes/SoloStartScreen.tsx) creates and saves a new session or loads an existing one. The session records the current phase and the data needed to present it. An encounter contains a draft, followed by a match after **Start Match**. A win clears the map location and enters rewards in one state transition. The reward retains the completed match for its log. Confirm and Skip return to the map. Victory over the boss and defeat clear the resumable session.

View handlers call `advanceAdventure` or `discoverAdventureRoad`. The view commits the returned session and current random position together. The combat view schedules opponent commands one at a time, and each command saves the resulting match and any encounter result. Keep randomness behind the session's seeded stream for map events, shuffles, random targets, and loot. Use state transitions for mechanics and committed events for presentation or analytics. Resuming renders the saved phase and log, then schedules the next command if it is the opponent's turn.

Changing serialized combat data can invalidate saves. Check the schema guards and the resume tests when changing card IDs, roster shape, pending targets, map phases, or the structure of combat events.

Schema 43 active and completed matches load with 5 Focus for each side. The migration preserves card zones, logs, pending targets, rewards, and the random position. The next save writes schema 44.

## Code entry points

| Change | Start here |
| --- | --- |
| Match setup, legal plays, turn order, and terminal results | [`sharedCombat.ts`](../src/utils/sharedCombat.ts) and [`types/sharedCombat.ts`](../src/types/sharedCombat.ts) |
| Card zones, target filters, effect order, and shield allocation | [`sharedCombatCards.ts`](../src/utils/sharedCombatCards.ts), [`sharedCombatEffects.ts`](../src/utils/sharedCombatEffects.ts), and [`shield.ts`](../src/utils/shield.ts) |
| Draft schedule, encounter restrictions, and AI decisions | [`disciplineDraft.ts`](../src/utils/disciplineDraft.ts), [`encounterDraft.ts`](../src/utils/encounterDraft.ts), and [`sharedCombatOpponent.ts`](../src/utils/sharedCombatOpponent.ts) |
| Roster contents, card stats, effects, art, and reward cards | [`sharedCombatCatalog.ts`](../src/utils/sharedCombatCatalog.ts) and [`sharedCombatCardDescriptions.ts`](../src/utils/sharedCombatCardDescriptions.ts) |
| Enemy configurations and Arena | [`monsterCatalog.ts`](../src/utils/monsterCatalog.ts) under `sharedCombat`, [`monsterFactory.ts`](../src/utils/monsterFactory.ts), and [`arenaCatalog.ts`](../src/utils/arenaCatalog.ts) |
| Map topology, encounter progression, and reward swaps | [`soloMap.ts`](../src/utils/soloMap.ts), [`sharedAdventure.ts`](../src/utils/sharedAdventure.ts), and [`deckDrafting.ts`](../src/utils/deckDrafting.ts) |
| Interaction and combat presentation | [`SharedCombatView.tsx`](../src/features/gameplay/components/SharedCombatView.tsx), [`CombatLog.tsx`](../src/features/gameplay/components/CombatLog.tsx), [`AdventureRewardModal.tsx`](../src/features/gameplay/components/AdventureRewardModal.tsx), and [`SoloMapBoard.tsx`](../src/features/gameplay/components/map/SoloMapBoard.tsx) |

The pre-cutover `gameplayStore.ts`, separate wall views, legacy rune catalogues, and schema 42 persistence still have source and tests in the repo. Follow the entry points above for the active route. Some shared files contain both generations of data. For example, the enemy's `sharedCombat` configuration drives current play, while `turnCycle` and `rewardCardNames` describe the earlier combat system. `combatPreviewStore.ts` provides test fixtures.

## Verification

Run build and lint, then the Adventure tests relevant to the change. This command covers the main path, including drafts, effects, map travel, save and resume, and the catalogue.

```bash
npx vitest run src/routes/SoloStartScreen.test.tsx src/utils/{sharedAdventure,sharedCombat,disciplineDraft,soloPersistence,soloMap,arenaCatalog,shield}.test.ts
```

Run `npx vitest run` for the full suite. At the Stage 9 cutover, the suite had 265 passes and the same 50 legacy failures as before the cutover. Compare failing test names when touching code used by both engines.

For UI and persistence changes, check Continue Run after a draft pick, during a mandatory target, and after selecting a reward and a replacement. Verify focus enters each restored choice and returns to End Turn or the map when the choice resolves. Keep the opponent's private draws and discards out of the public log.
