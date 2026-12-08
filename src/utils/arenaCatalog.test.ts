import { describe, expect, it } from 'vitest';
import { getArenaLibrary, getArenaMonsterDetails } from './arenaCatalog';
import { MONSTER_CATALOG } from './monsterCatalog';
import { SHARED_COMBAT_CATALOG } from './sharedCombatCatalog';

describe('arenaCatalog', () => {
  it('lists every shared-combat rune with the five starter slots first in each Discipline', () => {
    const library = getArenaLibrary();
    expect(library.map(({ discipline }) => discipline)).toEqual(SHARED_COMBAT_CATALOG.disciplines);

    const listedIds = new Set<string>();
    for (const { discipline, starterCards, rewardCards } of library) {
      const [base, second, third, fourth, fifth] = starterCards.map(({ id }) => id);
      expect(starterCards).toHaveLength(5);
      expect([second, third]).toEqual([base, base]);
      expect(new Set([base, fourth, fifth]).size).toBe(3);
      for (const card of [...starterCards, ...rewardCards]) {
        expect(card.disciplineId).toBe(discipline.id);
        listedIds.add(card.id);
      }
      expect(rewardCards.some(({ id }) => starterCards.some((card) => card.id === id))).toBe(false);
    }
    expect(listedIds).toEqual(new Set(Object.keys(SHARED_COMBAT_CATALOG.cards)));
  });

  it('shows the six five-card Disciplines and shared combat metadata for each encounter', () => {
    for (const monster of Object.values(MONSTER_CATALOG)) {
      const details = getArenaMonsterDetails(monster.id);
      expect(details.monster).toBe(monster);
      expect(details.roster).toHaveLength(6);
      expect(details.roster.every(({ cards }) => cards.length === 5)).toBe(true);
      expect(details.monster.sharedCombat.preferredDisciplines).toHaveLength(3);
    }
    expect(getArenaMonsterDetails('goblin').loot).toBeNull();
    expect(getArenaMonsterDetails('shade').loot?.map(({ name }) => name)).toEqual(['Void Rend', 'Hollow Grasp', 'Unmake']);
  });

  it('shows Golem Lord’s roster override, encounter restrictions and empty loot pool', () => {
    const details = getArenaMonsterDetails('golem-lord');
    expect(details.roster.find(({ discipline }) => discipline === 'Frost')?.cards.map(({ name }) => name)).toEqual([
      'Rimeguard', 'Rimeguard', 'Icebound', 'Icebound', 'Thaw',
    ]);
    expect(details.monster.sharedCombat.draftOverrides).toEqual({ forced: { opponent: ['frost'] }, blocked: { player: ['life'] } });
    expect(details.loot).toEqual([]);
  });
});
