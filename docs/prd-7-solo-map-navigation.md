# Greenwood navigation

The Adventure map connects encounters and preserves discovered paths for backtracking. [Shared-board combat](prd-9-shared-board-combat.md) covers matches and rewards.

## Tile topology

Tiles use integer grid coordinates and a 256×256 local coordinate space. The camp at tile `(0,0)` starts at its center, `(128,128)`, with access to all eight roads. Forest locations form the path A–B–C–D.

| Forest location | Local position | Roads |
| --- | --- | --- |
| A | `(91,73)` | `left-75`, `top-75` |
| B | `(137,100)` | `top-195`, `right-75` |
| C | `(95,160)` | `left-155`, `bottom-75` |
| D | `(156,190)` | `right-155`, `bottom-195` |

Roads join opposing edges at the same offset. A frontier road reveals a neighboring tile and leads to the location on its receiving edge. Once both tiles exist, the reachable target is the connected location across the boundary. Internal moves and cross-tile moves are limited to graph neighbors. Backtracking through camp, cleared locations, and empty locations remains available.

## Encounters and discovery

- Greenwood has a finite pool of combat event tokens. Assign tokens as tiles are revealed. When the pool is exhausted, remaining positions can be empty. The active Adventure pool uses combat tokens from the region catalogue.
- The run's win count sets the type of all uncleared ordinary encounters, including those already visible. The first three wins are against Goblin, Witch, and Shade. Subsequent ordinary encounters remain Shade.
- After three wins, the next newly revealed tile places Golem Lord. The usual placement excludes the arrival site. When the pool is already empty, the fallback can place the boss on the arrival site. Frontier exploration remains possible until a boss has been discovered. Once the boss is placed and the pool is empty, existing routes remain traversable.
- Arriving at an uncleared combat or boss location opens its Discipline Draft. A win marks the location cleared and advances the run before opening any reward. Confirming or skipping the reward returns to the same location. Golem Lord's defeat completes the run.

## State and interaction

Save discovered tiles, remaining tokens, cleared events, the current position, and the active encounter in the Adventure session. A road reveal can be saved before the arrival, so a reload during travel can show the revealed tile with the player still at the last committed position. Walking, camera movement, and focus stay in the UI.

The map distinguishes the current position, reachable locations, uncleared encounters, cleared locations, and unexplored roads. Travel locks map input during animation. Keyboard travel keeps real focus and the map restores focus to the current location when a reward closes.

[`soloMap.ts`](../src/utils/soloMap.ts) owns topology and navigation. [`sharedAdventure.ts`](../src/utils/sharedAdventure.ts) supplies the active pool, encounter tiers, and boss unlock. [`SoloMapBoard.tsx`](../src/features/gameplay/components/map/SoloMapBoard.tsx) renders movement and markers. The [architecture guide](architecture.md) covers session persistence.
