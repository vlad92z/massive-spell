import type { CharacterRoster, MatchCommand, SharedMatch } from '../../types/sharedCombat';
import { createSharedMatch, getLegalPlacementPositions } from '../../utils/sharedCombat';
import { getPendingTargetPositions } from '../../utils/sharedCombatEffects';
import { createStarterRoster, STARTER_COMBAT_CATALOG } from '../../utils/sharedCombatCatalog';
import { createSharedCombatStore } from './gameplayStore';

export const PREVIEW_MATCHUPS = {
  'fire-frost': { label: 'Fire vs Frost', player: ['fire', 'wind', 'life'], opponent: ['frost', 'void', 'lightning'] },
  'fire-lightning': { label: 'Fire vs Lightning', player: ['fire', 'wind', 'life'], opponent: ['lightning', 'frost', 'void'] },
  'frost-wind': { label: 'Frost vs Wind', player: ['frost', 'fire', 'life'], opponent: ['wind', 'void', 'lightning'] },
} as const;

export type PreviewMatchup = keyof typeof PREVIEW_MATCHUPS;

function createPreviewRoster(name: string, maxHealth: number, picks: readonly string[]): CharacterRoster {
  const roster = createStarterRoster(name, maxHealth);
  return {
    ...roster,
    disciplines: [
      ...picks.map((id) => roster.disciplines.find((group) => group.disciplineId === id)!),
      ...roster.disciplines.filter((group) => !picks.includes(group.disciplineId)),
    ],
  };
}

function choosePreviewOpponentCommand(match: SharedMatch): MatchCommand {
  if (match.pendingTarget) {
    const [position] = getPendingTargetPositions(match, STARTER_COMBAT_CATALOG);
    return { type: 'select-target', seat: 'opponent', position };
  }
  for (const cardId of match.sides.opponent.hand) {
    const [position] = getLegalPlacementPositions(match, 'opponent', cardId, STARTER_COMBAT_CATALOG);
    if (position) return { type: 'place-card', seat: 'opponent', cardId, position };
  }
  return { type: 'end-turn', seat: 'opponent' };
}

export function createCombatPreviewStore(matchup: PreviewMatchup = 'fire-frost') {
  const picks = PREVIEW_MATCHUPS[matchup];
  let randomSeed = 42;
  const random = () => {
    randomSeed = (Math.imul(randomSeed, 1664525) + 1013904223) >>> 0;
    return randomSeed / 2 ** 32;
  };
  const match = createSharedMatch({
    player: { roster: createPreviewRoster('Arcane Apprentice', 75, picks.player), draftedDisciplines: picks.player },
    opponent: { roster: createPreviewRoster('Goblin', 18, picks.opponent), draftedDisciplines: picks.opponent },
  }, STARTER_COMBAT_CATALOG, () => 0.99);
  return createSharedCombatStore(match, STARTER_COMBAT_CATALOG, random, choosePreviewOpponentCommand);
}
