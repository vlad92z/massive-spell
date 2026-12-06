import { createStore } from 'zustand/vanilla';
import type { CharacterRoster, CombatCatalog, PlaceCardCommand, SharedMatch } from '../../types/sharedCombat';
import { createSharedMatch, placeMatchCard } from '../../utils/sharedCombat';
import { STARTER_DISCIPLINES } from '../../utils/sharedCombatCatalog';

export const PREVIEW_COMBAT_CATALOG = {
  disciplines: STARTER_DISCIPLINES,
  cards: {
    cinder: { id: 'cinder', name: 'Cinder', disciplineId: 'fire', power: 3, shield: 0 },
    rimeguard: { id: 'rimeguard', name: 'Rimeguard', disciplineId: 'frost', power: 1, shield: 2 },
    gust: { id: 'gust', name: 'Gust', disciplineId: 'wind', power: 1, shield: 0 },
    'void-shard': { id: 'void-shard', name: 'Void Shard', disciplineId: 'void', power: 2, shield: 0 },
    sprout: { id: 'sprout', name: 'Sprout', disciplineId: 'life', power: 2, shield: 0 },
    spark: { id: 'spark', name: 'Spark', disciplineId: 'lightning', power: 2, shield: 0 },
  },
} satisfies CombatCatalog;

function createPreviewRoster(name: string, maxHealth: number): CharacterRoster {
  return {
    name,
    maxHealth,
    disciplines: Object.values(PREVIEW_COMBAT_CATALOG.cards).map((card) => ({
      disciplineId: card.disciplineId,
      cards: Array.from({ length: 5 }, (_, index) => ({ id: `${card.id}-${index + 1}`, definitionId: card.id })),
    })),
  };
}

interface CombatPreviewState {
  match: SharedMatch;
  placeCard: (command: PlaceCardCommand) => void;
}

export function createCombatPreviewStore() {
  return createStore<CombatPreviewState>()((set) => ({
    match: createSharedMatch({
      player: { roster: createPreviewRoster('Arcane Apprentice', 75), draftedDisciplines: ['fire', 'wind', 'life'] },
      opponent: { roster: createPreviewRoster('Goblin', 18), draftedDisciplines: ['frost', 'void', 'lightning'] },
    }, PREVIEW_COMBAT_CATALOG, () => 0.99),
    placeCard: (command) => set((state) => {
      const match = placeMatchCard(state.match, command, PREVIEW_COMBAT_CATALOG);
      return match === state.match ? state : { match };
    }),
  }));
}
