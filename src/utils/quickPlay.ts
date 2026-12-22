import type { CombatEngine, CombatUpdate, GameTransition } from '../types/combatEngine';
import type { CombatCatalog, MatchCommand, MatchSeat, SharedMatch } from '../types/sharedCombat';
import type { DisciplineDraft } from './disciplineDraft';
import { createDisciplineDraft, getDraftOptions, pickDiscipline } from './disciplineDraft';
import { localCombatEngine, mapCombatUpdate } from './localCombatEngine';
import { createRandomStream } from './randomStream';
import { createSharedMatch } from './sharedCombat';
import { randomIndex } from './sharedCombatCards';
import { createStarterRoster, STARTING_HEALTH, SHARED_COMBAT_CATALOG, STARTER_DISCIPLINES } from './sharedCombatCatalog';
import { DEFAULT_MATCH_RULES, LINE_CONTROL_RULES } from './sharedCombatQueries';

export type QuickPlaySession = {
  seed: number;
  randomState: number;
} & ({ draft: DisciplineDraft; match: null } | { draft: null; match: SharedMatch });

export type QuickPlayAction = MatchCommand
  | { type: 'pick'; disciplineId: string }
  | { type: 'opponent-draft-pick' }
  | { type: 'start-match' }
  | { type: 'opponent-step' };

const catalog = SHARED_COMBAT_CATALOG;
const disciplineIds = STARTER_DISCIPLINES.map(({ id }) => id);
export const QUICK_PLAY_ROSTER = createStarterRoster('Arcane Apprentice', STARTING_HEALTH);
const opponentRoster = createStarterRoster('Goblin', STARTING_HEALTH);

export const QUICK_PLAY_MATCH_RULES = { ...DEFAULT_MATCH_RULES, timeoutOutcome: 'draw', simultaneousDefeatOutcome: 'draw' } as const;

function quickPlayEntries(playerDisciplines: readonly string[]) {
  return {
    player: { roster: QUICK_PLAY_ROSTER, draftedDisciplines: playerDisciplines },
    opponent: { roster: opponentRoster, draftedDisciplines: disciplineIds.filter((id) => !playerDisciplines.includes(id)) },
  };
}

// The controlled balance playtest still uses the original combat rules.
export function createQuickPlayMatch(
  playerDisciplines: readonly string[], firstSeat: MatchSeat, random: () => number, matchCatalog: CombatCatalog = catalog,
) {
  return createSharedMatch(quickPlayEntries(playerDisciplines), matchCatalog, random, { ...QUICK_PLAY_MATCH_RULES, firstSeat });
}

export function createQuickPlaySession(seed = Math.floor(Math.random() * 2 ** 32)): QuickPlaySession {
  return {
    seed: seed >>> 0,
    randomState: seed >>> 0,
    draft: createDisciplineDraft({ player: disciplineIds, opponent: disciplineIds }),
    match: null,
  };
}

export function advanceQuickPlay(session: QuickPlaySession, action: QuickPlayAction): QuickPlaySession;
export function advanceQuickPlay(
  session: QuickPlaySession, action: QuickPlayAction, combatEngine: CombatEngine, signal?: AbortSignal,
): GameTransition<QuickPlaySession>;
export function advanceQuickPlay(
  session: QuickPlaySession, action: QuickPlayAction, combatEngine: CombatEngine = localCombatEngine, signal?: AbortSignal,
): GameTransition<QuickPlaySession> {
  const { draft, match, randomState } = session;
  function applyUpdate(update: CombatUpdate): QuickPlaySession {
    return update && !signal?.aborted
      ? { ...session, draft: null, match: update.match, randomState: update.randomState } : session;
  }

  if (draft) {
    const random = createRandomStream(randomState);
    if (action.type === 'pick') {
      const picked = pickDiscipline(draft, 'player', action.disciplineId);
      return picked === draft ? session : { ...session, draft: picked };
    }
    if (action.type === 'opponent-draft-pick') {
      const options = getDraftOptions(draft, 'opponent');
      if (!options.length) return session;
      const reply = pickDiscipline(draft, 'opponent', options[randomIndex(options.length, random.next)]);
      return { ...session, draft: reply, randomState: random.getState() };
    }
    if (action.type !== 'start-match' || draft.activeSeat !== null) return session;
    const firstSeat = random.next() < 0.5 ? 'player' : 'opponent';
    return mapCombatUpdate(combatEngine({ type: 'start-match', randomState: random.getState(),
      entries: quickPlayEntries(draft.picked.player), rules: { ...QUICK_PLAY_MATCH_RULES, ...LINE_CONTROL_RULES, firstSeat },
    }, signal), applyUpdate);
  }
  if (action.type === 'pick' || action.type === 'opponent-draft-pick' || action.type === 'start-match' || match.result) return session;
  if (action.type === 'opponent-step') {
    if (match.activeSeat !== 'opponent') return session;
    return mapCombatUpdate(combatEngine({ type: 'opponent-step', randomState, match,
      policy: { type: 'turn-search' },
    }, signal), applyUpdate);
  }
  if (action.seat !== 'player' || match.activeSeat !== 'player') return session;
  return mapCombatUpdate(combatEngine({ type: 'command', randomState, match, command: action }, signal), applyUpdate);
}
