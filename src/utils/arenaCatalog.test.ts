import { describe, expect, it } from 'vitest';
import { getArenaLibrary, getArenaMonsterDetails } from './arenaCatalog';
import { MONSTER_CATALOG } from './monsterCatalog';
import { SHARED_COMBAT_CATALOG } from './sharedCombatCatalog';

describe('arenaCatalog', () => {
  it('uses the updated names for the renamed runes', () => {
    const names = {
      cinder: 'Firebolt', pyre: 'Pyroblast', 'fire-shatter': 'Enflame',
      'ice-block': 'Frost Armor', rimeguard: 'Ice Block', 'frost-blast': 'Ice Gorge',
      'frost-shatter': 'Crystallize', whirlwind: 'Equilibrium', 'wind-shatter': 'Tempest',
      'void-shard': 'Shadowbolt', 'void-blast': 'Dark Matter', spark: 'Lightning Bolt',
      'lightning-shatter': 'Thunder Strike', circuit: 'Short Circuit', shock: 'Spark',
      charge: 'Power Source',
    } as const;
    for (const [id, name] of Object.entries(names)) {
      expect(SHARED_COMBAT_CATALOG.cards[id as keyof typeof SHARED_COMBAT_CATALOG.cards].name).toBe(name);
    }
  });

  it('lists five distinct runes per Discipline', () => {
    const library = getArenaLibrary();
    expect(library.map(({ discipline }) => discipline)).toEqual(SHARED_COMBAT_CATALOG.disciplines);

    const listedIds = new Set<string>();
    for (const { discipline, starterCards, rewardCards } of library) {
      expect(starterCards).toHaveLength(5);
      expect(rewardCards).toEqual([]);
      const plain = starterCards.slice(0, 1);
      const unique = starterCards.slice(1, 4);
      const shatter = starterCards[4];
      const shielded = discipline.id === 'frost' || discipline.id === 'life';
      expect(new Set(plain.map(({ id }) => id)).size).toBe(1);
      for (const card of plain) {
        expect(card.disciplineId).toBe(discipline.id);
        expect(card.power).toBe(shielded ? 3 : 4);
        expect(card.shield).toBe(shielded ? 6 : 0);
        expect(card.consume ?? card.cast ?? card.passive).toBeUndefined();
        listedIds.add(card.id);
      }
      for (const card of unique) {
        expect(card.disciplineId).toBe(discipline.id);
        expect(card.id).not.toBe(plain[0].id);
        listedIds.add(card.id);
      }
      expect(shatter).toMatchObject({ disciplineId: discipline.id, shield: 0 });
      listedIds.add(shatter.id);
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
    expect(getArenaMonsterDetails('goblin').loot).toEqual([]);
    expect(getArenaMonsterDetails('shade').loot).toEqual([]);
  });

  it('shows Golem Lord’s baseline roster, encounter restrictions and empty loot pool', () => {
    const details = getArenaMonsterDetails('golem-lord');
    expect(details.roster.find(({ discipline }) => discipline === 'Frost')?.cards.map(({ name }) => name)).toEqual([
      'Ice Block', 'Frost Nova', 'Ice Gorge', 'Frost Armor', 'Crystallize',
    ]);
    expect(details.monster.sharedCombat.draftOverrides).toEqual({ forced: { opponent: ['frost'] }, blocked: { player: ['life'] } });
    expect(details.loot).toEqual([]);
  });
});
