# Shared-board game architecture

[Shared-board combat](prd-9-shared-board-combat.md) defines the game rules. [Greenwood navigation](prd-7-solo-map-navigation.md) defines the map. This guide identifies the code that implements them.

The main menu opens [Quick Play](../src/routes/QuickPlayScreen.tsx), where New Game starts a draft and Continue loads an unfinished game. [Quick Play setup](../src/utils/quickPlay.ts) alternates Discipline picks against the AI and uses the same match rules, roster, and [turn search](../src/utils/sharedCombatTurnSearch.ts) as the controlled playtest. Adventure remains available at `/solo` and uses its encounter tactics.

## State ownership

| State | Owner | Persistence |
| --- | --- | --- |
| Run, draft, match, random position, and reward choice | [`AdventureSession`](../src/utils/adventureSession.ts), held by [`SharedAdventureView`](../src/features/gameplay/components/SharedAdventureView.tsx) | Schema 47 in browser localStorage through [`soloPersistence.ts`](../src/utils/soloPersistence.ts) |
| Quick Play draft or match and random position | [`QuickPlaySession`](../src/utils/quickPlay.ts), held by [`QuickPlayScreen`](../src/routes/QuickPlayScreen.tsx) | Separate versioned save through [`quickPlayPersistence.ts`](../src/utils/quickPlayPersistence.ts), cleared when the match ends |
| Audio preferences and shared menu UI | [`uiStore.ts`](../src/state/stores/uiStore.ts), read through [`useUIState.ts`](../src/hooks/useUIState.ts) | Volume and mute preference have their own keys |
| DOM focus, hand selection, map animation, rules visibility, and log playback position | The component displaying them | Component-local |

[`SoloStartScreen.tsx`](../src/routes/SoloStartScreen.tsx) creates and saves a new session or loads an existing one. The session records the current phase and the data needed to present it. An encounter contains a draft, followed by a match after **Start Match**. A win clears the map location and enters rewards in one state transition. The reward retains the completed match for its log. Confirm and Skip return to the map. Victory over the boss and defeat clear the resumable session.

View handlers call `advanceAdventure`, `discoverAdventureRoad`, or `advanceQuickPlay`. [`useGameSession`](../src/features/gameplay/hooks/useGameSession.ts) commits the session and random position together, animates each accepted transition, and schedules one opponent step at a time. Resuming renders the saved phase and log, then schedules the next command if it is the opponent's turn.

Changing serialized combat data can invalidate saves. Check the schema guards and the resume tests when changing card IDs, roster shape, pending targets, map phases, or the structure of combat events.

Schema 43 active and completed matches load with 5 Focus for each side. Schemas 43 and 44 map retired runes to their Discipline's remaining definition. Schemas 43 through 45 retain their per-rune Shield. Adventure schema 46 and Quick Play schema 1 distribute remaining pooled Shield to placed runes, first up to each rune's printed Shield and then assigning any excess to the first shielded rune or first owned rune. An empty side cannot carry over a Shield pool. The migration preserves instance IDs, card zones, board Power, logs, pending targets, reward selections and the random position. The next save writes Adventure schema 47 or Quick Play schema 2. A resumed match uses its saved opening rules and Focus balances. Newly created matches give the first seat 3 Focus and attack on the opening turn.

## Combat engine

[`CombatEngine`](../src/types/combatEngine.ts) is the interface between the session transitions and combat resolution. [`App`](../src/App.tsx) supplies [`localCombatEngine`](../src/utils/localCombatEngine.ts) to both routes by default. Pass an async engine to `App` to use an API. The same adapter handles three requests.

| Request | Engine responsibility |
| --- | --- |
| `start-match` | Create the match from its drafted entries and rules, including the opening hands. |
| `command` | Resolve the requested draw, placement, target selection, or End Turn, including all triggered effects. |
| `opponent-step` | Choose and resolve one opponent command. A mandatory target can be the next separate step. |

Return the updated match and random position together. The updated player hand carries drawn rune identities. Appended public log entries carry the opponent action and its effects for animation, audio, and playback. Preserve earlier log entries and rune instance IDs across responses. Return `null` for a rejected command and reject the promise for a request failure. The session waits for a response before committing or scheduling another step. It can retry against the same saved state and abort the request when the view closes.

The interface uses the existing full `SharedMatch` snapshot for local saves and a stateless engine. It includes private card zones. A server that keeps those zones private should use a player-visible snapshot and a server-owned match ID and revision. A stateful adapter should make retries idempotent, since aborting a request can still leave the server action committed. Map travel, draft picks, and rewards run in the mode's session transitions.

## Code entry points

| Change | Start here |
| --- | --- |
| Match setup, turn order, and terminal results | [`sharedCombat.ts`](../src/utils/sharedCombat.ts) and [`types/sharedCombat.ts`](../src/types/sharedCombat.ts) |
| Legal plays, target selection, and board stats for both rules and UI | [`sharedCombatQueries.ts`](../src/utils/sharedCombatQueries.ts) |
| Card zones, target filters, effect order, and damage | [`sharedCombatCards.ts`](../src/utils/sharedCombatCards.ts) and [`sharedCombatEffects.ts`](../src/utils/sharedCombatEffects.ts) |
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
