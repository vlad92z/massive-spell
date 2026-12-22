import type { MonsterId } from '../types/game';
import type { CharacterRoster } from '../types/sharedCombat';
import { createDisciplineDraft, getDraftOptions, pickDiscipline, type DisciplineDraft, type DraftRules } from './disciplineDraft';
import { MONSTER_CATALOG, type MonsterDefinition } from './monsterCatalog';
import { createMonsterRoster } from './monsterFactory';
import { createStarterRoster, STARTING_HEALTH } from './sharedCombatCatalog';

export interface EncounterDraft {
  monster: MonsterDefinition;
  player: CharacterRoster;
  opponent: CharacterRoster;
  draft: DisciplineDraft;
}

export function pickEncounterOpponentDiscipline(draft: DisciplineDraft, monster: MonsterDefinition): DisciplineDraft {
  const options = getDraftOptions(draft, 'opponent');
  if (!options.length) return draft;
  const pick = monster.sharedCombat.preferredDisciplines.find((id) => options.includes(id)) ?? options[0];
  return pickDiscipline(draft, 'opponent', pick);
}

function runOpponentDraft(session: EncounterDraft): EncounterDraft {
  let { draft } = session;
  while (draft.activeSeat === 'opponent') {
    const next = pickEncounterOpponentDiscipline(draft, session.monster);
    if (next === draft) break;
    draft = next;
  }
  return { ...session, draft };
}

export function createEncounterDraft(monsterId: MonsterId, rules?: DraftRules, player = createStarterRoster('Arcane Apprentice', STARTING_HEALTH)): EncounterDraft {
  const monster: MonsterDefinition = MONSTER_CATALOG[monsterId];
  const opponent = createMonsterRoster(monster);
  const draft = createDisciplineDraft({
    player: player.disciplines.map(({ disciplineId }) => disciplineId),
    opponent: opponent.disciplines.map(({ disciplineId }) => disciplineId),
  }, rules, monster.sharedCombat.draftOverrides);
  return runOpponentDraft({ monster, player, opponent, draft });
}

export function pickEncounterDiscipline(session: EncounterDraft, id: string): EncounterDraft {
  const draft = pickDiscipline(session.draft, 'player', id);
  return draft === session.draft ? session : runOpponentDraft({ ...session, draft });
}

