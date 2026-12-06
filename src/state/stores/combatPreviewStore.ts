import type { CharacterRoster, CombatCatalog, MatchCommand, SharedMatch } from '../../types/sharedCombat';
import { createSharedMatch, getLegalPlacementPositions } from '../../utils/sharedCombat';
import { getPendingDestroyPositions } from '../../utils/sharedCombatEffects';
import { STARTER_DISCIPLINES } from '../../utils/sharedCombatCatalog';
import { createSharedCombatStore } from './gameplayStore';

export const PREVIEW_COMBAT_CATALOG = {
  disciplines: STARTER_DISCIPLINES,
  cards: {
    cinder: { id: 'cinder', name: 'Cinder', disciplineId: 'fire', power: 3, shield: 0 },
    furnace: { id: 'furnace', name: 'Furnace', disciplineId: 'fire', power: 2, shield: 0, consume: { owner: 'friendly', disciplineId: 'fire' } },
    scorch: { id: 'scorch', name: 'Scorch', disciplineId: 'fire', power: 2, shield: 0, cast: {
      type: 'destroy', selection: 'manual', count: 1, filter: { owner: 'enemy', maxPower: { value: 2, inclusive: true } },
    } },
    rimeguard: { id: 'rimeguard', name: 'Rimeguard', disciplineId: 'frost', power: 1, shield: 2 },
    gust: { id: 'gust', name: 'Gust', disciplineId: 'wind', power: 1, shield: 0, passive: { trigger: 'start-turn', effect: { type: 'gain-power', amount: 1 } } },
    'void-shard': { id: 'void-shard', name: 'Void Shard', disciplineId: 'void', power: 2, shield: 0, cast: {
      type: 'destroy', selection: 'random', count: 1, filter: { owner: 'enemy', adjacent: true },
    } },
    sprout: { id: 'sprout', name: 'Sprout', disciplineId: 'life', power: 2, shield: 0, passive: {
      trigger: 'end-turn', effect: { type: 'grant-shield', amount: 1, target: 'lowest-shield-friendly', adjacent: true },
    } },
    spark: { id: 'spark', name: 'Spark', disciplineId: 'lightning', power: 2, shield: 0, passive: {
      trigger: 'overload', effect: { type: 'destroy', selection: 'random', count: 1, filter: { adjacent: true, owner: 'enemy', maxPower: { value: 2, inclusive: true } } },
    } },
    thunderclap: { id: 'thunderclap', name: 'Thunderclap', disciplineId: 'lightning', power: 1, shield: 0, cast: {
      type: 'destroy', selection: 'all', filter: { adjacent: true }, powerPerDestroyed: 1,
    } },
  },
} satisfies CombatCatalog;

const previewRosterCards: Record<string, readonly string[]> = {
  fire: ['cinder', 'cinder', 'cinder', 'furnace', 'scorch'],
  frost: Array(5).fill('rimeguard'),
  wind: Array(5).fill('gust'),
  void: Array(5).fill('void-shard'),
  life: Array(5).fill('sprout'),
  lightning: ['spark', 'spark', 'spark', 'spark', 'thunderclap'],
};

function createPreviewRoster(name: string, maxHealth: number): CharacterRoster {
  return {
    name,
    maxHealth,
    disciplines: STARTER_DISCIPLINES.map(({ id }) => ({
      disciplineId: id,
      cards: previewRosterCards[id].map((definitionId, index) => ({ id: `${id}-${index + 1}`, definitionId })),
    })),
  };
}

function choosePreviewOpponentCommand(match: SharedMatch): MatchCommand {
  if (match.pendingDestroy) {
    const [position] = getPendingDestroyPositions(match, PREVIEW_COMBAT_CATALOG);
    return { type: 'select-target', seat: 'opponent', position };
  }
  for (const cardId of match.sides.opponent.hand) {
    const [position] = getLegalPlacementPositions(match, 'opponent', cardId, PREVIEW_COMBAT_CATALOG);
    if (position) return { type: 'place-card', seat: 'opponent', cardId, position };
  }
  return { type: 'end-turn', seat: 'opponent' };
}

export function createCombatPreviewStore() {
  let randomSeed = 42;
  const random = () => {
    randomSeed = (Math.imul(randomSeed, 1664525) + 1013904223) >>> 0;
    return randomSeed / 2 ** 32;
  };
  const match = createSharedMatch({
    player: { roster: createPreviewRoster('Arcane Apprentice', 75), draftedDisciplines: ['fire', 'wind', 'life'] },
    opponent: { roster: createPreviewRoster('Goblin', 18), draftedDisciplines: ['frost', 'void', 'lightning'] },
  }, PREVIEW_COMBAT_CATALOG, () => 0.99);
  return createSharedCombatStore(match, PREVIEW_COMBAT_CATALOG, random, choosePreviewOpponentCommand);
}
