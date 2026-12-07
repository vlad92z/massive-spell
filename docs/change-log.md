# Massive Spell: Arcane Arena Changelog

Historical milestones. Entries below the shared-board cutover describe the rules at the time they shipped. See the [current combat PRD](prd-9-shared-board-combat.md) and [map PRD](prd-7-solo-map-navigation.md) for active rules.

## Shared-board Adventure cutover

- Adventure moved to a single shared board with pre-match Discipline Draft, persistent hands between turns, and attacks from board Power.
- Added Consume, Cast, and Passive effects with mandatory target continuation, ordered Overloads, and a public combat log.
- Greenwood now progresses through Goblin, Witch, Shade, and Golem Lord. Normal victories can upgrade the run roster through same-Discipline swaps.
- Schema 43 saves drafts, active matches, and reward choices. The earlier save schema and temporary preview route were retired.

## Earlier releases

### 1. Combat Redesign

- Implemented solo combat around hand, spell wall, enemy, player health, and shield.
- Replaced score-target victory with enemy HP defeat and a queued enemy Attack 5 intent.
- Added turn flow: draw up to 6 runes, cast matching wall slots, end turn, discard hand, enemy attacks, draw again.
- Made wall slots charge over turns, with effects resolving only when a slot completes.
- Returned wall, spent charge, hand, and discard runes to the deck on victory before opening draft rewards.

### 2. Rune + Artifact Effects

- Implemented registry-backed rune and artefact effects using serializable effect refs.
- Split rune data into rarity, cast effects, and passive effects.
- Made artefacts passive-only effect sources instead of hard-coded artefact-id branches.
- Kept active passive sources to completed wall runes and selected artefacts.
- Invalidated old persisted solo saves instead of migrating legacy combat state.

### 3. Rune Type Identities

- Implemented defined rarity ladders and identities for Fire, Frost, Life, Lightning, Void, and Wind.
- Added completed-wall-only counting for synergy, fragile, adjacency, targeting, passives, and mutation effects.
- Added deterministic damage, healing, shield, draw, dust, mutation, retrigger, pulse, explosive, and vampire rules.
- Made board mutation encounter-scoped, with destroyed, converted, returned, wall, and charge-spent runes recovered on victory.
- Prevented retrigger recursion and kept random targeting deterministic among eligible completed cells.

### 4. Dual-Type Wall Slots

- Replaced fixed rune wall slots with Fire/Void, Lightning/Wind, and Life/Frost slot families.
- Allowed empty unlocked slots to accept either rune in their family.
- Locked partial slots to the exact first real rune type until completion.
- Kept completed slots resolved and counted as the completing rune type.
- Invalidated existing solo saves for the new wall-slot state shape.

### 5. Rarity-Based Rune Resourcing

- Replaced row-based wall charge costs with rarity-based costs.
- Made Common runes cast immediately, Uncommon require 1 charge, Rare require 2, and Epic require 3.
- Made the first staged rune define slot type and charge requirement; later charge runes must match exact type.
- Made incomplete staged runes persist across turns without counting for synergy, passives, or completed-wall targeting.
- Made completed wall entries copies while physical staged and charge runes move through encounter zones only.

### 6. Victory Pack Drafting

- Replaced victory draft rows with six rune-type packs: Fire, Life, Wind, Frost, Void, and Lightning.
- Made each pack contain exactly 3 runes of the selected type.
- Guaranteed every generated pack has at least one uncommon-or-better rune.
- Allowed players to pick one pack or skip without adding runes.
- Removed draft artefact passives, Draft buttons, heal reward, max-health reward, Better Runes reward, and Robe multi-select behavior from this draft flow.

### Removed / Replaced Systems

- Runeforges.
- Pattern lines.
- Original Arcane Overload meter and Channel effects.
- RuneScore win condition.
- Connected-segment scoring.
- Row-based wall charge costs.
- Old victory draft row bonuses.

### 7. Immediate Rune Placement

- Removed rune charging, staged runes, charge progress, and charge-only audio/UI.
- Made every rune rarity fill a compatible empty wall slot and resolve effects immediately.
- Removed the obsolete adjacent-charge effect and invalidated charge-based solo saves.

### 8. Solo Map Navigation

- Added a persistent, lazily generated forest tile grid before solo encounters.
- Added graph-adjacent encounter and road travel with cleared-location backtracking.
- Added Fire, Frost, Life, and Wind map markers with keyboard-accessible movement.
- Temporarily auto-cleared map encounters while preserving an explicit future combat handoff.
- Invalidated combat-only solo saves for the map-state schema.

### 9. Map Combat Loop

- Made uncleared map locations launch the existing Goblin encounter.
- Kept cleared locations available for movement without replaying combat.
- Returned to the map after rune-pack rewards and cleared the completed location.
- Preserved health, deck rewards, enemy scaling, and map progress between encounters.

### 10. Consumption and Destroy

- Consume now casts over an occupied rune on either configured wall; the destination wall owns the new rune's passives.
- Destroy now explicitly targets self or opponent, supports mandatory manual/random multi-target resolution, and excludes its source on self-targets.
- Removed Skip and the obsolete adjacent-removal Consume effect; persisted manual Destroy keeps its remaining count.
- Changed Headwind and Amplify Magic to Destroy-own. Avalanche displays `Destroy a rune`; Golem Lord resolves it randomly against the player wall.
