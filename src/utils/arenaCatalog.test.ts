import { describe, expect, it } from 'vitest';
import { getArenaMonsterDetails } from './arenaCatalog';
import { MONSTER_CATALOG } from './monsterCatalog';

describe('arenaCatalog', () => {
  it('shows the six five-card Disciplines and shared combat metadata for each encounter', () => {
    for (const monster of Object.values(MONSTER_CATALOG)) {
      const details = getArenaMonsterDetails(monster.id);
      expect(details.monster).toBe(monster);
      expect(details.roster).toHaveLength(6);
      expect(details.roster.every(({ cards }) => cards.length === 5)).toBe(true);
      expect(details.monster.sharedCombat.preferredDisciplines).toHaveLength(3);
    }
    expect(getArenaMonsterDetails('goblin').loot).toBeNull();
    expect(getArenaMonsterDetails('shade').loot?.map(({ name }) => name)).toEqual(['Void Shard', 'Hollow Grasp', 'Unmake']);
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
