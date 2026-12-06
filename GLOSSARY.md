# Massive Spell combat redesign

Terms for the shared-board combat design.

## Cards and combat

**Discipline**  
A group of rune cards that a player can pick before a match. Each rune belongs to one Discipline. Fire, Frost, Wind, Void, Life, and Lightning are the starting Disciplines.  
_Avoid_ Element, rune type

**Roster**  
The 30 cards a character brings into an Adventure run, grouped into six **Disciplines** of five. A victory reward can replace a card within its **Discipline** for the rest of that run.

**Discipline Draft**  
The pre-match selection of three **Disciplines** per player from their **Roster**. Picking a **Discipline** locks that choice for the other player.

**Match Deck**  
The 15 cards a player brings into a match from the three **Disciplines** they pick in the **Discipline Draft**.

**Draw Pile**  
The current stack of cards available to draw. It starts with the shuffled **Match Deck** and is replenished from the discard pile when a player attempts to draw from it while empty.

**Shared Board**  
The grid where both players place their rune cards. Its default size is 4 × 4.

**Round**  
One turn per player, beginning with the match's first player.

**Power**  
A card value that effects can change. A player's attack starts with the total **Power** of their cards on the **Shared Board** after their end-of-turn **Passives**.

**Committed Damage**  
The amount of damage fixed at the start of an attack or damage effect. The defender's **Shields** absorb damage before any excess reaches their health.

**Shield**  
A card value that absorbs damage dealt to its owner. Each eligible shield absorbs as much remaining damage as it can, moving from left to right and top to bottom.

**Shield Break**  
The removal of a card from the **Shared Board** when its existing **Shield** is reduced to zero. For a single hit, all Shield Breaks occur before their **Overloads** resolve.

**Combat Log**  
The ordered record of what happened in a match, including plays, triggered effects, damage, and card removals.

## Rune effects

**Consume**  
An effect that requires the player to place a card over an eligible card on the **Shared Board**. The new card absorbs the consumed card's **Power**.

**Cast**  
An effect that triggers when a card is played.

**Passive**  
An effect with a trigger defined by the card, such as the start of a turn, the end of a turn, or removal from the **Shared Board**.

**Destroy**  
An effect that removes eligible cards from the **Shared Board**. The card casting the effect is ineligible.

**Overload**  
A **Passive** triggered when a card is destroyed, consumed, or removed because its **Shield** was depleted. Returning a card to hand leaves its **Overload** dormant.
