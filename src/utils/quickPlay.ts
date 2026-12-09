import type { CombatCatalog, MatchCommand, MatchSeat, SharedMatch } from '../types/sharedCombat';
import { createRandomStream } from './adventureSession';
import type { DisciplineDraft } from './disciplineDraft';
import { createDisciplineDraft, getDraftOptions, pickDiscipline } from './disciplineDraft';
import { applyMatchCommand, createSharedMatch, DEFAULT_MATCH_RULES } from './sharedCombat';
import { randomIndex } from './sharedCombatCards';
import { createStarterRoster, SHARED_COMBAT_CATALOG, STARTER_DISCIPLINES } from './sharedCombatCatalog';
import { chooseTurnSearchCommand } from './sharedCombatTurnSearch';

export type QuickPlaySession = {
  seed: number;
  randomState: number;
} & ({ draft: DisciplineDraft; match: null } | { draft: null; match: SharedMatch });

type QuickPlayAction = MatchCommand
  | { type: 'pick'; disciplineId: string }
  | { type: 'start-match' }
  | { type: 'opponent-step' };

const catalog = SHARED_COMBAT_CATALOG;
const disciplineIds = STARTER_DISCIPLINES.map(({ id }) => id);
export const QUICK_PLAY_ROSTER = createStarterRoster('Arcane Apprentice', 75);
const opponentRoster = createStarterRoster('Goblin', 75);

export const QUICK_PLAY_MATCH_RULES = { ...DEFAULT_MATCH_RULES, timeoutOutcome: 'draw', simultaneousDefeatOutcome: 'draw' } as const;

export function createQuickPlayMatch(
  playerDisciplines: readonly string[], firstSeat: MatchSeat, random: () => number, matchCatalog: CombatCatalog = catalog,
) {
  return createSharedMatch({
    player: { roster: QUICK_PLAY_ROSTER, draftedDisciplines: playerDisciplines },
    opponent: { roster: opponentRoster, draftedDisciplines: disciplineIds.filter((id) => !playerDisciplines.includes(id)) },
  }, matchCatalog, random, { ...QUICK_PLAY_MATCH_RULES, firstSeat });
}

export function createQuickPlaySession(seed = Math.floor(Math.random() * 2 ** 32)): QuickPlaySession {
  return {
    seed: seed >>> 0,
    randomState: seed >>> 0,
    draft: createDisciplineDraft({ player: disciplineIds, opponent: disciplineIds }),
    match: null,
  };
}

export function advanceQuickPlay(session: QuickPlaySession, action: QuickPlayAction): QuickPlaySession {
  const { draft, match } = session;
  const random = createRandomStream(session.randomState);
  if (draft) {
    if (action.type === 'pick') {
      const picked = pickDiscipline(draft, 'player', action.disciplineId);
      if (picked === draft) return session;
      const options = getDraftOptions(picked, 'opponent');
      const reply = pickDiscipline(picked, 'opponent', options[randomIndex(options.length, random.next)]);
      return { ...session, draft: reply, randomState: random.getState() };
    }
    if (action.type !== 'start-match' || draft.activeSeat !== null) return session;
    const firstSeat = random.next() < 0.5 ? 'player' : 'opponent';
    const started = createQuickPlayMatch(draft.picked.player, firstSeat, random.next);
    return { ...session, draft: null, match: started, randomState: random.getState() };
  }
  if (action.type === 'pick' || action.type === 'start-match' || match.result) return session;
  if (action.type === 'opponent-step' ? match.activeSeat !== 'opponent' : action.seat !== 'player') return session;

  const command = action.type === 'opponent-step' ? chooseTurnSearchCommand(match, catalog) : action;
  const next = applyMatchCommand(match, command, catalog, random.next);
  return next === match ? session : { ...session, match: next, randomState: random.getState() };
}
