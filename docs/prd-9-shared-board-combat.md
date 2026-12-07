# Shared-board combat implementation plan

Build a playable match in Adventure with fixed decks first. Add the effect engine and combat log next, then draft, enemy progression, and rewards. Each stage below has a check that can pass independently before the next stage begins.

## Combat contract

### Roster and draft

- A character roster contains six Disciplines, each with five cards. The starter roster uses Fire, Frost, Wind, Void, Life, and Lightning. Each group starts with three copies of one rune and one copy each of two others. Every rune belongs to one Discipline. Additional characters can use different sets of six.
- Both sides select three Disciplines from their own rosters before each match. A pick locks that Discipline for the other side. Standard Adventure opens with the human picking first and taking the first combat turn. Configure draft priority and combat priority independently.
- Define draft order as a sequence of seat-and-pick-count entries. Start with alternating single picks. A sequence of 2/3/1 gives each side three picks, while 1/2/2/1/1 gives the first side four and fails standard validation. Include each side's quota in the rules so a future asymmetric variant can change it explicitly.
- An encounter can force or block picks for either side. Show these rules before drafting. Reserve forced Disciplines for their assigned side, count them against its quota, and skip any fulfilled picks. Require at least one legal draft completion at setup and reject choices that leave either side unable to finish. A completed standard draft gives each side a 15-card match deck.

### Match flow

- Start at full health with an empty, persistent shared board. Its default dimensions are 4 rows × 4 columns. A card instance is in exactly one match zone at a time: its owner's draw pile, hand, discard pile, or the board. The same definition can have multiple instances, each with its own identity. Power and Shield changes on the board belong to the placed instance.
- Both sides draw two cards at match setup. The turn sequence is draw one, resolve the active side's start Passives, play any number of legal cards, resolve its end Passives, then attack. Unplayed cards stay in hand. Every draw into a six-card hand goes to discard. Shuffle discard into the draw pile when a draw is attempted and the draw pile is empty. End Turn remains available with a full board or an empty hand.
- Resolve timed Passives in board order, skipping a source that leaves the board before its turn to trigger. Compute attack damage from the active side's current total board Power after end Passives. Skip the opening turn's attack under the default rules. Fire's self-damage is a separate effect that can still resolve on that turn. Power and Shield are nonnegative integers.
- Set the default limit to 40 completed rounds, one turn per side. Resolve the final attack and its effects before checking the limit. Timeout ends Adventure in defeat and yields a draw under the PvP rules. Keep the threshold and outcome in a replaceable match-end rule. Adventure is the playable mode delivering these rules.

### Card and damage resolution

| Effect or action | Resolution |
| --- | --- |
| Ordinary play | Place the card in an empty square and resolve its Cast. There is no mana cost. |
| Consume | Require an eligible occupied square. Capture the old rune's current Power, move it to its owner's discard, and place the new rune there with its own Shield and the absorbed Power. Resolve the old rune's Overload chain, then resolve the new rune's Cast if that instance is still on the board. |
| Destroy | Exclude the source instance. Adjacency includes diagonals. Resolve a random, mandatory manual, or all-target effect against its eligible set. A manual count picks one at a time and recalculates eligibility, stopping at the requested count or when the set is empty. An all-target effect removes its targets together. Count actual direct removals for bonuses such as +1 Power per card destroyed. |
| Return | Move the rune to its owner's hand, or to that owner's discard when the hand is full. Reset its board stats and emit a Return event. Overload triggers on Destroy, Consume, and Shield Break. |
| Damage | Commit the amount. Spend as much as possible on each shielded card belonging to the defender, from left to right and top to bottom. Remove every depleted card in the batch, put those cards in their owners' discards, and apply excess damage to health. Then resolve the queued Overloads. An unshielded card stays on the board through the hit. An effect that reduces an existing Shield to zero also causes a Shield Break. |
| Overload chain | Capture each removed card's owner, position, and last board stats. Queue Overloads in the order of removal, using board order for a batch. Finish any chain started by the current Overload before continuing with the next queued sibling. For example, if A and B were removed together and A destroys C, the trigger order is A, C, B. |

Give cards at most one effect in each of Consume, Cast, and Passive. Keep each slot extensible so raising the limit becomes a catalog validation change and an explicit ordering decision. Express targeting as data that can combine ownership, Discipline, adjacency, and Power bounds. Support manual targets for Cast effects and placement for Consume. Use automatic targets for timed Passives and Overload in the first card set.

**Playtest defaults for edge cases.** Run Fire's self-damage through the same shield resolver against its owner. Check for defeat after the current effect and its mandatory Overload chain, before another Cast, attack, or turn begins. If both sides end that resolution at zero HP, Adventure treats it as defeat and the PvP rules return a draw. A committed multi-Destroy continues if its source leaves the board, and a bonus to that source applies only if it survives. For a target choice that has no legal candidates, log that the effect found no target and continue. An unplayable Consume card stays in hand.

### Victory and run progression

- On a normal victory, offer one rune from each drafted Discipline for the first playtest. An encounter-specific pool can override the mix. A Life-only pool can offer three distinct Life cards even if the player drafted no Life, as long as the roster contains Life. Filter incompatible offers by roster, and use an authored alternative or a smaller offer set when necessary.
- Choose an offer, then choose an existing card instance of that Discipline to replace. Apply the swap as one operation so the roster always has six groups of five. The roster may hold duplicate definitions. Offers in the same reward are distinct definitions. The player can skip the reward. A final boss ends the run after victory.
- A later encounter inherits the improved roster and starts both players at full health. Ramp difficulty through enemy roster strength, AI play, encounter draft constraints, and HP. Replace healing shrines, permanent card deletion, and the mana-artefact event in Greenwood's active event pool with combat or empty sites.

## Prototype starter roster

These 18 definitions produce 30 physical cards. Power, Shield, names, and exact targeting are starting values for playtesting. Use existing card art. The draft and reward screens should show all five cards in a group, including copies.

| Discipline | Starter rune ×3 | Unique rune ×1 | Unique rune ×1 |
| --- | --- | --- | --- |
| Fire | **Cinder** · 3 Power | **Furnace** · 3 Power. Consume a friendly Fire rune. Cast deals 2 damage to its owner. | **Scorch** · 2 Power. Cast destroys one enemy rune with at most 2 Power. |
| Frost | **Rimeguard** · 1 Power, 2 Shield | **Icebound** · 2 Power, 2 Shield. Consume a friendly Frost rune. | **Thaw** · 1 Power. Cast returns an adjacent enemy rune with at most 2 Power to its owner's hand. |
| Wind | **Gust** · 1 Power. Cast draws one card for its owner. | **Tailwind** · 2 Power. Consume a friendly Wind rune. Cast makes both players draw one. | **Crosswind** · 2 Power. Cast returns one adjacent enemy rune to its owner's hand. |
| Void | **Void Shard** · 2 Power | **Hollow Grasp** · 1 Power. Consume an enemy rune with at most 2 Power. Cast discards a random card from the opponent's hand. | **Unmake** · 1 Power. Cast destroys one enemy rune. |
| Life | **Sprout** · 2 Power | **Regrowth** · 1 Power. Consume an enemy rune with at most 1 Power. Start Passive heals its owner for 2. | **Bark Ward** · 2 Power, 1 Shield. End Passive gives 1 Shield to the adjacent friendly rune with the least Shield, with ties decided in board order. |
| Lightning | **Spark** · 2 Power. Overload destroys a random adjacent enemy rune with at most 2 Power. | **Arcflash** · 3 Power. Consume a friendly Lightning rune. | **Thunderclap** · 1 Power. Cast destroys all adjacent runes and gains 1 Power per rune it destroys. |

Use Power caps for the first enemy Consume cards. This keeps a single copy from swallowing a large Power stack. All six Disciplines can interact with an opposing rune. Life has the narrowest opening at 1 Power, so test it on a board occupied by higher-Power runes before settling that threshold.

## Staged refactor

### 0. Capture the baseline and make a preview entry point

Run `npm run build`, `npm run lint`, and `npx vitest run`. At plan writing, build and lint passed. Vitest reported 186 passed and 72 failed across 258 tests, including failures in legacy effects, monster fixtures, and map movement. Track relevant existing failures so new regressions can be identified.

Add a temporary dev-only entry to a fixed match inside `/solo`, using the existing Adventure shell and an isolated fixture. Build the new rules in `src/utils/` with serializable types in `src/types/`. Integrate through a narrow adapter in the gameplay store during the preview. Keep regular Adventure saves outside the preview's state.

**Pass when** the current Adventure launch works as it did at baseline and the dev entry mounts the fixture. Each later pull request should pass its focused Vitest files, build, and lint. Compare the full suite against the baseline and reconcile replaced combat expectations at cutover. Address still-relevant map regressions before enabling the new flow.

**Preview entry:** Run `npm run dev` and select **Combat Preview** on the Adventure start screen, or open `/solo?combat-preview`. The preview opens with the Discipline draft. Use `/solo?combat-preview&encounter=witch` to inspect a restricted draft, or `/solo?combat-preview=fixed` for the fixed matchups. Run `npx vitest run src/routes/SoloStartScreen.test.tsx` to check the preview alongside the regular Adventure launch and production behavior.

**Baseline after fixture cleanup:** 209 passing, 52 failing. Map navigation, persistence, tooltip, artwork, shield, and focused gameplay audio checks pass. Compare full-suite failures by test name until the old combat is retired. Carry forward behavior that belongs in the redesign as its replacement lands.

| Remaining failures | Count | Stage for replacement coverage |
| --- | ---: | --- |
| Encounter initialization and gameplay-store rules | 13 | Stages 2, 5, 6, and 8 cover turn flow, effects, and Adventure events. |
| Separate boards, legacy effects, and rune catalogs | 31 | Stages 3–6 cover shield damage, targeting, triggers, and card definitions. |
| Scripted monster and Arena catalogues | 5 | Stage 7 covers opponent configuration and Arena presentation. |
| Add-only victory rewards and the mana artefact | 3 | Stage 8 covers reward swaps and the Greenwood event pool. |

### 1. Model the shared board and card zones

Introduce the Discipline catalog, card definitions and instances, character roster, each side's health and zones, board dimensions, and match rules. Give both sides the same shape. Keep the run roster independent of match zones. Accept commands through pure rule functions with injectable or seeded random decisions. Derive legal slots and board Power from state. A store action commits the result, and React renders it.

**Pass when** 30 roster cards form a legal 15-card fixture deck per side, repeat definitions get distinct IDs, and the board works at 4×4 and a rectangular size such as 3×5. Invalid coordinates, wrong ownership, and placing a card twice leave state intact. Assert that each match card occupies exactly one zone.

### 2. Play a full match using plain cards

Connect a shared card grid to `SoloGameBoard.tsx` and route fixture actions through `gameplayStore.ts`. Reuse the hand card rendering, player/enemy panels, End Turn, and board keyboard conventions. Implement opening draws, kept hands, overflow, discard recycling, legal unlimited plays, attacks, and terminal results. Use a fixture opponent that makes legal plays through the same command path.

**Pass when** both sides open on two cards and get a third before acting, the human can play all three, the opening attack is skipped, and the enemy's first attack uses its own board Power. Verify the sixth card is kept, the seventh is discarded, a draw from an empty pile reshuffles, cards in play are excluded, and a full board still allows End Turn. Set a two-round limit in a fixture to test both timeout outcomes and a kill on the last allowed attack. Play a complete match from the preview.

### 3. Add shield allocation and the combat log

Adapt the row-major allocation already in `src/utils/shield.ts` to owned cards on a shared grid. Keep allocation in a small policy called by the damage resolver. Emit structured events for plays, attack commitment, each shield's absorption, HP damage, removals, and results. Feed the on-screen log and existing sound or animation hooks from those events. Group events under the action that caused them. The board can highlight each affected card, while the hit remains one rules operation.

**Pass when** shields `[2, 3]` facing 4 damage leave the first card broken, the second at 1 Shield, and HP unchanged. With 6 damage, both break and 1 reaches HP. Put an attacker-owned shield between them and confirm it stays intact. Verify that the log records the actual shield amounts and causes in order.

### 4. Implement Consume, Destroy, and pending targets

Add typed target filters and reuse the current mandatory targeting pattern from `RuneTargetPrompt.tsx` and the store's continuation logic. Add consume placement, selected and seeded-random Destroy, all-adjacent Destroy, and a Power-changing effect. Show legal placement and target squares and the remaining count. Both the human and AI submit the same validated commands.

**Pass when** a 2-Power card consuming a legal 5-Power card lands at 7, and the old instance is in its owner's discard. Check combined ownership, Discipline, and inclusive or exclusive Power filters. Ask for five Destroy targets with only two available and require both. Show that the source is ineligible, diagonal targets qualify, and a bonus counts only direct removals. Confirm that a full board still offers legal Consume targets.

### 5. Resolve Passives and Overload chains

Add ordered start- and end-of-turn Passives and a serializable effect continuation for mandatory targeting. Route every removal through one path that records the reason and captures a source snapshot. Remove an entire batch before resolving any resulting Overload. Resolve each new chain before resuming its siblings. Extend the combat log with named effect sources, targets, no-target results, and parent event IDs so nested triggers are readable.

**Pass when** an end Passive removes friendly Power before the attack is committed, and an earlier Passive can remove a later source before it triggers. Assert A, C, B log order for a three-Overload chain, with A and B already absent when A resolves. Check that a consumed rune can destroy its replacement before it casts. When one hit breaks two shields, the log must show both breaks and HP spillover before the first Overload. A shield granted during that chain can absorb the next hit.

### 6. Implement the remaining effects and seed the starter cards

Add Draw for either or both sides, random discard, Return, Heal, Shield grants, and self-damage. Use seeded random selection and the same damage resolver for Fire. Build the 18 starter definitions listed above and reuse the existing artwork and audio. Every playable card label should come from its actual effect definition to keep tooltips, draft previews, and the log in sync.

**Pass when** both sides can draw from Tailwind without exposing the opponent's card identities, Void can discard from a populated hand and resolve against an empty one, healing caps at max HP, and Return clears board stat changes with no Overload entry. Check Return into a full hand, Fire self-damage with a shield, and a starter roster with exactly the specified copies and at least one Consume per Discipline. Play Fire against Lightning and Frost against Wind in the preview.

### 7. Add the draft screen and opponent configurations

Add a draft phase before deal. Resolve forced and blocked choices before presenting the first decision. Let the opponent draft and play through the same legal actions as the human. Start with a small heuristic for legal plays and targets using visible board state and the opponent's own hand. Rework `monsterCatalog.ts` around rosters, encounter overrides, HP, difficulty, and loot. Update the Arena catalogue to display that data in place of legacy turn cycles.

**Pass when** alternating picks and 2/3/1 create two 15-card decks, the invalid standard schedule is rejected, and two partially overlapping character rosters lock only the selected Discipline IDs. Test a forced enemy pick, a blocked player choice, and a choice that would strand the other side later. Play identical seeds twice and get identical automated decisions and trigger order. In Adventure, inspect the overridden picks before committing the first one.

### 8. Connect rewards and ramp Adventure difficulty

Replace add-only reward logic in `deckDrafting.ts` with offer generation and same-Discipline swaps. Adapt `DeckDraftingModal.tsx` for offer, replacement, confirmation, and skip. Tag a small pool of stronger or situational reward cards by Discipline so early wins can change future matchups. Wire match outcomes through the existing Adventure route and map. Retune Greenwood's enemy sequence and remove the outdated active events. Use enemy roster quality and play as difficulty levers alongside HP.

**Pass when** a normal win offers three drafted Disciplines, a Life-only override still works when Life was undrafted, an incompatible roster receives a valid fallback, and the final boss goes straight to run victory. A swap preserves five cards per group, rejects a wrong-Discipline replacement, and changes the next match only when the upgraded Discipline is drafted. Manually complete two encounters and verify that the second starts at full HP with updated draft choices and a stronger enemy.

**Adventure Preview** is available from Combat Preview or at `/solo?combat-preview=adventure` during development. Greenwood progresses through Goblin, Witch, and Shade. After three wins, the next explored tile reveals Golem Lord. Upgrades carry through the current preview run.

### 9. Switch normal Adventure to the new match flow

Version `soloPersistence.ts` from schema 42 at cutover. Save the draft and match state, seeded random position, pending mandatory target, reward selection, and combat log. Invalidated saves return to New Run. Keep display playback and DOM focus local to components. Derive UI from the saved resolution without replaying mechanics, audio, rewards, or analytics. Remove the temporary preview path and retire replaced two-wall, mana, scripted-turn, and old win-condition logic. Update the rules overlay, README, and project instructions to describe the shipped flow.

**Pass when** Continue Run works after a draft pick, mid-Destroy, and midway through a reward choice, with no repeated effect or card swap. Verify keyboard focus follows selection, mandatory targeting owns input, modal focus returns correctly, and the compact board cards show owner, Power, and Shield at normal and narrow widths. Confirm that hidden hand identities stay private in the combat view and public log. Run build, lint, and the full suite against the new default route.

### 10. Playtest the balance before tuning the numbers

Run at least 20 paired starts with the same decks and seeds and the first player swapped. Compare opening attack protection on and off, then compare the default draft order with 2/3/1. Track win rate by seat, rounds to finish, full-board turns with zero legal plays, and how often a reward swap improves a later matchup. Include at least one manual run through Greenwood with combat log review.

**Pass when** the team can reproduce an opening advantage, a board stall, or a confusing chain from a saved seed and the log. Tune starting HP, card stats, enemy rosters, and reward pools from those results. If stalls cluster around friendly-only Consume, prioritize a legal opposing-board answer in that matchup before changing the board's dimensions or the round limit.
