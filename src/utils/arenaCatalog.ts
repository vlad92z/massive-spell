/** Read-only Arena presentation data derived from the shared-board catalogues. */
import type { MonsterId } from '../types/game';
import type { CombatCardDefinition, CombatCatalog } from '../types/sharedCombat';
import { MONSTER_CATALOG, type MonsterDefinition } from './monsterCatalog';
import { createMonsterRoster } from './monsterFactory';
import { ADVENTURE_REWARD_CARD_IDS, createStarterRoster, STARTING_HEALTH, SHARED_COMBAT_CATALOG } from './sharedCombatCatalog';

export function getArenaLibrary() {
  const { cards }: CombatCatalog = SHARED_COMBAT_CATALOG;
  const starterRoster = createStarterRoster('Arcane Apprentice', STARTING_HEALTH);

  return starterRoster.disciplines.map(({ disciplineId, cards: rosterCards }) => {
    const discipline = SHARED_COMBAT_CATALOG.disciplines.find(({ id }) => id === disciplineId)!;
    const starterCards = rosterCards.map(({ definitionId }) => cards[definitionId]);
    const starterIds = new Set(starterCards.map(({ id }) => id));
    const rewardCards = Object.values(cards).filter((card) => card.disciplineId === disciplineId && !starterIds.has(card.id));

    return { discipline, starterCards, rewardCards };
  });
}

export interface ArenaMonsterDetails {
  monster: MonsterDefinition;
  roster: { discipline: string; cards: CombatCardDefinition[] }[];
  loot: CombatCardDefinition[] | null;
}

export function getArenaMonsterDetails(monsterId: MonsterId): ArenaMonsterDetails {
  const monster: MonsterDefinition = MONSTER_CATALOG[monsterId];
  const { disciplines, cards } = SHARED_COMBAT_CATALOG;
  const { lootCardIds } = monster.sharedCombat;
  return {
    monster,
    roster: createMonsterRoster(monster).disciplines.map((group) => ({
      discipline: disciplines.find(({ id }) => id === group.disciplineId)!.name,
      cards: group.cards.map(({ definitionId }) => cards[definitionId as keyof typeof cards]),
    })),
    loot: lootCardIds ? lootCardIds.map((id) => cards[id]) : ADVENTURE_REWARD_CARD_IDS.length > 0 ? null : [],
  };
}
