/** Read-only Arena presentation data derived from the shared-board opponent configuration. */
import type { MonsterId } from '../types/game';
import type { CombatCardDefinition } from '../types/sharedCombat';
import { MONSTER_CATALOG, type MonsterDefinition } from './monsterCatalog';
import { createMonsterRoster } from './monsterFactory';
import { STARTER_COMBAT_CATALOG } from './sharedCombatCatalog';

export interface ArenaMonsterDetails {
  monster: MonsterDefinition;
  roster: { discipline: string; cards: CombatCardDefinition[] }[];
  loot: CombatCardDefinition[] | null;
}

export function getArenaMonsterDetails(monsterId: MonsterId): ArenaMonsterDetails {
  const monster: MonsterDefinition = MONSTER_CATALOG[monsterId];
  const { disciplines, cards } = STARTER_COMBAT_CATALOG;
  const { lootCardIds } = monster.sharedCombat;
  return {
    monster,
    roster: createMonsterRoster(monster).disciplines.map((group) => ({
      discipline: disciplines.find(({ id }) => id === group.disciplineId)!.name,
      cards: group.cards.map(({ definitionId }) => cards[definitionId as keyof typeof cards]),
    })),
    loot: lootCardIds ? lootCardIds.map((id) => cards[id]) : null,
  };
}
