# Allocate shield damage before resolving Overload

Superseded by the [persistent rune Shield](../prd-9-shared-board-combat.md#effects-and-damage).

Resolve a hit in one batch. Commit its damage, spend it against the defending player's shields in row-major order, remove depleted cards together, then apply excess damage to health. Queue the broken cards' Overloads in board order and resolve them after the hit, finishing each resulting chain before the next sibling Overload. The combat log records each shield's contribution, the excess damage, and the trigger order.

## Considered options

The earlier design rotated one damage point at a time across shields and paused on each Shield Break. Allocating the hit once makes it easier to see why specific runes broke and which effects they triggered. Shields created during Overload can absorb later hits.

## Consequences

Keep shield allocation replaceable and expose ordered damage and effect events for presentation. The rules determine the outcome and the interface controls how quickly players see it.
