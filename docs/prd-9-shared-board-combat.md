# Shared-board combat

Adventure at `/solo` uses this design. Stages 0–9 delivered the shared board, combat effects, Discipline Draft, Greenwood progression, and save and resume. Stage 10 is the balance playtest plan below. See the [architecture guide](architecture.md) for implementation and verification.

## Roster and draft

- A character roster contains six Disciplines of five cards each. The starter character uses Fire, Frost, Wind, Void, Life, and Lightning. Each group starts with three copies of one rune and one each of two others. Future characters can bring different sets of six Disciplines.
- Each side drafts three Disciplines from its roster before each encounter. A pick locks that Discipline for the other side. The completed draft supplies 15 cards per side. Forced picks reserve their Disciplines and count against the quota. Blocked picks are unavailable to the specified side. Reject encounters and individual picks that prevent a legal completion.
- Standard Adventure alternates single picks starting with the human. The draft schedule is a list of seats and pick counts. The draft order and the first combat seat can be configured independently. A 2/3/1 schedule meets standard quotas. An alternating 1/2/2/1/1 schedule gives the first seat four picks and fails standard validation. The match engine still requires three Disciplines per seat.

## Match flow

- Start both sides at full health on an empty shared board. The default is 4×4. Every card instance belongs to one side and occupies exactly one zone at a time. A placed instance holds its current Power and Shield.
- Deal five cards to each side. Resolve start-of-turn Passives, then spend Focus to draw or play Runes. Unplayed cards stay in hand. See [Focus](#focus-playtest-spec) for costs, overflow, and reset timing.
- End Turn resolves end-of-turn Passives before the attack commits the active seat's total board Power. Timed Passives resolve in board order and skip sources removed before their trigger. Opening protection skips the first end-of-turn attack. It leaves card effects such as Fire self-damage active.
- Reaching zero health ends the match after the current effect and its Overload chain finish. Simultaneous defeat is a loss in Adventure. Check timeout after the final permitted attack and its effects. The default is 40 completed rounds, one turn per side. Timeout is a loss in Adventure. The engine supports draw configurations for the round limit and simultaneous defeat. Adventure is the playable mode.

## Effects and damage

A card definition can carry one Consume, one Cast, and one Passive. Consume filters can combine owner, Discipline, and inclusive or exclusive Power bounds. Destroy and Return can also filter for adjacency, including diagonals. Timed Passives and Overload use automatic effects. Cast can require a target selection.

| Action | Resolution |
| --- | --- |
| Ordinary play | Spend 2 Focus, place the card on an empty square, and resolve its Cast. |
| Consume | Replace an eligible rune. Put the old instance in its owner's discard. The new instance keeps its own Shield and adds the old rune's current Power to its own. Resolve the old rune's Overload chain, then Cast if the new rune still occupies the square and the match can continue. |
| Destroy | Exclude the source. Remove all eligible targets in a batch, sample eligible targets at random, or require manual picks. Manual picks recheck eligibility after each removal and stop at the requested count, when no candidates remain, or when the match ends. If the source is removed, a pending Destroy can still continue. Any Power bonus counts direct removals and applies only to a surviving source. |
| Return | Send the selected card to its owner's hand, or to that owner's discard if the hand is full. Placement later uses base stats. Return bypasses Overload. |
| Discard | A hand discard or paid Draw overflow triggers board Passives that react to discarded runes, regardless of which side discarded. Board removals and Return overflow follow their own rules. |
| Damage | Commit the amount. Spend as much as possible on each defending shield from left to right and top to bottom. Remove depleted runes together and apply excess damage to health before resolving their Overloads. Existing unshielded runes stay in play. Self-damage uses the same procedure against the source's owner. |
| Overload | Trigger on Destroy, Consume, or Shield Break. Capture the removed card and its origin before resolving. Finish a nested chain before continuing with its queued siblings. If a batch removes A and B in that order, and A removes C, the triggers run A, C, B. |

Invalid placement leaves the state unchanged. A Consume card without an eligible target stays in hand. An effect without an eligible target resolves without a selection and records that outcome where applicable. A mandatory target blocks further placement and End Turn until it resolves. The public combat log groups effects under their source actions and reports an opponent's hidden draws and discards by count.

See [the roster decision](adr/0001-draft-match-decks-from-a-fixed-run-roster.md) for why rewards preserve group size, and [the damage decision](adr/0002-resolve-shield-breaks-during-attacks.md) for why one hit allocates damage before its Overloads.

## Encounters and rewards

- Greenwood starts with Goblin, Witch, and Shade in order of run wins. A later encounter starts at full health with a fresh draft. Difficulty can vary through HP, roster overrides, draft restrictions, and opponent tactics.
- A normal win offers one card from each drafted Discipline by default. An authored loot pool can offer other Disciplines in the roster, including several cards from the same Discipline. Filter the pool against the roster and remove duplicate offers. A pool with fewer than three eligible offers can show fewer. An entirely incompatible nonempty pool falls back to default offers. An explicitly empty pool gives no reward.
- Choose one offer and replace a specific card of that Discipline. The swap keeps all groups at five cards and changes future match decks that draft that group. Skipping leaves the roster intact. Boss victory ends the run directly.
- Card stats, effects, starter lists, and reward IDs live in [`sharedCombatCatalog.ts`](../src/utils/sharedCombatCatalog.ts). Enemy rosters, restrictions, and loot overrides live under `sharedCombat` in [`monsterCatalog.ts`](../src/utils/monsterCatalog.ts). Use those catalogues for exact values.

## Discipline balance targets

Use two effectless 2-Focus benchmarks. The standard rune has 4 Power and 0 Shield. The defensive rune has 4 Power and 4 Shield. Compare how much Power each contributes to attacks and how much damage each absorbs over its time on the board. A newly placed rune normally contributes to its side's attack before the opponent can break its Shield. Opening attack protection and effects during the placement turn can change that timing.

Fire, Frost, Wind, Life, and Lightning each have a starter rune that must Consume an allied rune of any Discipline. Void has enemy Consume runes. Keep the Power transfer implicit in Consume text. Icebound starts with its own Shield regardless of the Power it absorbs.

| Discipline | Power tier | Identity |
| --- | --- | --- |
| Fire | High, with the highest sustained Power | End Passives reward crowded boards, counting runes on both sides. Casts and Passives can deal self-damage. |
| Frost | High | Every rune enters with Shield. Shield Break shortens its time on the board. Some runes provide Focus or Overload effects. |
| Void | Medium | Consume and Destroy remove board threats. Discard effects can target either side, and some runes benefit from discards. |
| Life | Medium | Casts and Passives can heal. Some runes provide Shield or Overload effects. |
| Lightning | Low | Overload and replaying a friendly rune's Cast provide tempo after setup. A replay effect can trigger one other friendly Cast and cannot target a replay effect. |
| Wind | Low, with the lowest Power | Immediate and passive Focus gains make Wind the most reliable source of extra plays. Return delays opposing runes. |

The tiers describe each group's typical runes. The shared 4-Power Consume slot applies across all three tiers.

## Stage 10 · Balance playtest plan

Run at least 20 paired starts with the same match decks and seeds and the first combat seat swapped. Compare opening attack protection on and off. In a separate comparison, vary the draft schedule between alternating single picks and 2/3/1, recording the resulting decks. Record win rate by seat, rounds to finish, full-board turns with zero legal plays, and how often a reward swap improves a later matchup. Include one manual Greenwood run and review its combat log.

Keep the seed, rules, drafted decks, and command sequence for any opening advantage, stalled board, or confusing trigger chain. Compare enemy HP, tactic weights, roster composition, card stats, and loot before tuning. In particular, test whether enemy Consume Power caps leave a reliable answer to a full opposing board. Void's Hollow Grasp can Consume an enemy with up to 2 Power. If stalls cluster around friendly-only Consume, test a way to interact with the opposing board before increasing board size or changing the round limit.

For Discipline comparisons, test the ten complementary splits of the starter roster at equal Health, with each side playing from both combat seats. Use 45–55% aggregate win rate per Discipline across comparable lineups as an initial target. Individual matchups may favour a particular synergy.

Arena's **Balance** view on localhost shows wins and turns to win by the three-Discipline combination. Count the turn on which the match ends, including lethal Casts. Rune attack contribution is its current Power at attack commitment. Average that contribution over placements with complete attack data. Track Shield absorption, self-damage absorbed, friendly and enemy Destroy counts, and removal counts by cause. Actual Health damage from attacks is measured per side.

Run `npm run balance:playtest` before changing the catalogue and again after. The default runs 20 seeded pairs per split with each opening protection setting, for 800 matches. Both sides use the same opponent policy and 75 starting Health. Timeouts and simultaneous defeats are draws. The terminal match turn and both decks are recorded in `logs/balance/matches.jsonl`. Local Adventure writes the same format on match completion. Arena filters by source and catalogue version, with an opening protection filter for controlled playtests.

## Focus playtest spec

Both sides start with 5 Focus and five cards. Keep unplayed cards between turns and retain the six-card hand limit. The active side can spend 1 Focus to draw one card or 2 Focus to play a Rune, in any legal order. Draw replaces the automatic turn draw. The same prices apply to both sides and all Runes.

- A paid Draw requires at least 1 Focus and a card in either the draw pile or discard pile. Shuffle the discard into an empty draw pile as usual. If the hand is full, spend the Focus and put the drawn card directly into the discard pile. This counts as a discard for future Rune effects that trigger on discard. A Draw with both piles empty leaves Focus untouched.
- A placement, including Consume, requires at least 2 Focus. Spend it when the Rune leaves the hand, before resolving the consumed Rune's Overload and the played Rune's Cast. An invalid placement leaves Focus untouched.
- A mandatory target must resolve before the side can draw, play another Rune, or end its turn. Resolving the target and ending the turn are free.

### Reset and card effects

Resolve the outgoing side's end Passives and attack, including any resulting Overloads. If the match continues, reset only the outgoing side to 5 Focus, including when opening protection skips the attack. Switch seats and resolve the incoming side's start Passives.

Focus gains and losses apply immediately to the specified side or sides. Gains can stack above 5 and losses stop at 0. The active side uses the adjusted total this turn. Changes to the inactive side persist into its next turn until its own reset. An End Passive that gives the opponent 1 Focus lets them start with 6 if they had 5. If their Start Passive also gives them 1, they have 7 when they can act.

Wind gains Focus through Casts and Overloads.

| Rune | Cast |
| --- | --- |
| Gust | Gain 1 Focus. |
| Squall | Overload. Gain 2 Focus. |
| Tailwind | Both sides gain 2 Focus. |

### Playtest

Record turns spent drawing for an answer, turns spent playing two or more Runes, and turns where a side can make no legal play. Check whether paid Draw helps a side recover when the opponent controls most of the board. Test Wind hands with multiple Gusts and Tailwind to see how often they enable four plays in one turn. When adding discard-triggered Runes, test a full hand with an empty draw pile and a single recyclable card for repeatable Focus refunds.
