# Massive Spell glossary

Terms used in shared-board Adventure. See the [combat PRD](docs/prd-9-shared-board-combat.md) for rule ordering and the [map PRD](docs/prd-7-solo-map-navigation.md) for travel.

## Adventure and drafting

| Term | Meaning |
| --- | --- |
| Adventure run | One expedition through Greenwood, from camp to boss victory or defeat. Map progress and roster upgrades carry between encounters in the run. |
| Encounter | A battle at a map location, beginning with a Discipline Draft and ending with a match result. |
| Discipline | The single group a rune belongs to. The starter Disciplines are Fire, Frost, Wind, Void, Life, and Lightning. Use **Discipline** in current designs and UI. `RuneType` also appears in older code and artwork metadata. |
| Roster | The 30 cards a character brings to the run, in six groups of five. |
| Discipline Draft | Pre-match selection of three Disciplines per side. Picked Disciplines become exclusive to their side. |
| Match Deck | The 15 card instances supplied by the side's drafted Disciplines. |
| Reward swap | Replace one existing roster card with an offered rune of the same Discipline. The player can skip. |

## Combat state

| Term | Meaning |
| --- | --- |
| Rune | A playable card. A card definition supplies base stats and effects. An instance has its own ID, so a deck can contain several copies of a definition. |
| Shared Board | The single grid where both sides place cards. A board cell holds a card instance and its current Power and Shield. |
| Health | A side's remaining life. A side at zero Health after the current effect chain is defeated. |
| Focus | A side's spendable budget for drawing cards and playing **Runes**. Card effects can change it during either side's **Turn**. |
| Draw Pile | Cards still available to draw. An attempt to draw from an empty pile shuffles in that side's discard. |
| Discard Pile | Where overflow draws, discards, consumed or destroyed cards, and cards removed by Shield Break go. A Return into a full hand also goes here. |
| Turn | One side's opportunity to act, from its start-of-turn steps through its attack. A round is one Turn per side. |
| Power | A board stat on each placed **Rune**. A side's Power is the sum of its runes' Power on the **Shared Board**. |
| Committed Damage | Damage fixed before shield allocation and health damage. |
| Shield | A board stat that absorbs incoming damage for the card's owner, in row order from top left. |
| Shield Break | Removal when an existing Shield is depleted by damage. The hit removes all depleted runes before their Overloads resolve. |
| Pending target | A mandatory target decision left by a Cast. The match can save and resume while waiting for it. |
| Combat Log | Public events recording commands, effects, damage, and removals. Draw and discard entries report counts. |

## Card effects

| Term | Meaning |
| --- | --- |
| Consume | Placement that replaces an eligible **Rune**. The new **Rune** adds the replaced rune’s current **Power** and enters with its own **Shield**. |
| Cast | An effect that triggers when a rune is played and survives any Overload caused by its Consume. |
| Passive | An effect with a defined trigger such as start of turn, end of turn, discard, or Overload. |
| Discard | Move a rune from hand to discard as an effect. A paid Draw into a full hand also counts as a discard. |
| Destroy | Remove eligible board cards and send them to their owners' discards. Effects that select targets exclude the source. A rune can explicitly destroy itself. |
| Return | Move a board card to its owner's hand or, if that hand is full, to discard. |
| Overload | A Passive triggered when its card is destroyed, consumed, or removed by Shield Break. A Return leaves it dormant. |
