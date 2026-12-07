import type { MonsterId } from '../../types/game';
import type { CharacterRoster, MatchCommand, MatchRules, SharedMatch } from '../../types/sharedCombat';
import { createDisciplineDraft, getDraftOptions, pickDiscipline, type DisciplineDraft, type DraftRules } from '../../utils/disciplineDraft';
import { MONSTER_CATALOG, type MonsterDefinition } from '../../utils/monsterCatalog';
import { createMonsterRoster } from '../../utils/monsterFactory';
import { createSharedMatch, getLegalPlacementPositions } from '../../utils/sharedCombat';
import { getPendingTargetPositions } from '../../utils/sharedCombatEffects';
import { createStarterRoster, SHARED_COMBAT_CATALOG } from '../../utils/sharedCombatCatalog';
import { chooseSharedOpponentCommand } from '../../utils/sharedCombatOpponent';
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
    const [position] = getPendingTargetPositions(match, SHARED_COMBAT_CATALOG);
    return { type: 'select-target', seat: 'opponent', position };
  }
  for (const cardId of match.sides.opponent.hand) {
    const [position] = getLegalPlacementPositions(match, 'opponent', cardId, SHARED_COMBAT_CATALOG);
    if (position) return { type: 'place-card', seat: 'opponent', cardId, position };
  }
  return { type: 'end-turn', seat: 'opponent' };
}

export function createCombatPreviewStore(matchup: PreviewMatchup = 'fire-frost') {
  const picks = PREVIEW_MATCHUPS[matchup];
  const match = createSharedMatch({
    player: { roster: createPreviewRoster('Arcane Apprentice', 75, picks.player), draftedDisciplines: picks.player },
    opponent: { roster: createPreviewRoster('Goblin', 18, picks.opponent), draftedDisciplines: picks.opponent },
  }, SHARED_COMBAT_CATALOG, () => 0.99);
  return createSharedCombatStore(match, SHARED_COMBAT_CATALOG, createSeededRandom(42), choosePreviewOpponentCommand);
}

function createSeededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

export interface CombatPreviewDraft {
  monster: MonsterDefinition;
  player: CharacterRoster;
  opponent: CharacterRoster;
  draft: DisciplineDraft;
}

function runOpponentDraft(session: CombatPreviewDraft): CombatPreviewDraft {
  let { draft } = session;
  while (draft.activeSeat === 'opponent') {
    const options = getDraftOptions(draft, 'opponent');
    const pick = session.monster.sharedCombat.preferredDisciplines.find((id) => options.includes(id)) ?? options[0];
    draft = pickDiscipline(draft, 'opponent', pick);
  }
  return { ...session, draft };
}

export function createCombatPreviewDraft(monsterId: MonsterId, rules?: DraftRules, player = createStarterRoster('Arcane Apprentice', 75)): CombatPreviewDraft {
  const monster: MonsterDefinition = MONSTER_CATALOG[monsterId];
  const opponent = createMonsterRoster(monster);
  const draft = createDisciplineDraft({
    player: player.disciplines.map(({ disciplineId }) => disciplineId),
    opponent: opponent.disciplines.map(({ disciplineId }) => disciplineId),
  }, rules, monster.sharedCombat.draftOverrides);
  return runOpponentDraft({ monster, player, opponent, draft });
}

export function pickCombatPreviewDiscipline(session: CombatPreviewDraft, id: string): CombatPreviewDraft {
  const draft = pickDiscipline(session.draft, 'player', id);
  return draft === session.draft ? session : runOpponentDraft({ ...session, draft });
}

export function createDraftedCombatPreviewStore(session: CombatPreviewDraft, seed = 42, rules?: Partial<MatchRules>) {
  if (session.draft.activeSeat !== null) throw new Error('Finish the Discipline draft before starting combat');
  const random = createSeededRandom(seed);
  const match = createSharedMatch({
    player: { roster: session.player, draftedDisciplines: session.draft.picked.player },
    opponent: { roster: session.opponent, draftedDisciplines: session.draft.picked.opponent },
  }, SHARED_COMBAT_CATALOG, random, rules);
  const tactics = session.monster.sharedCombat.difficulty === 'introductory' ? 0.5 : 1.25;
  return createSharedCombatStore(match, SHARED_COMBAT_CATALOG, random, (state) => chooseSharedOpponentCommand(state, SHARED_COMBAT_CATALOG, tactics));
}
