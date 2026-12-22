import { LINE_CONTROL_RULES } from './sharedCombatQueries';
import type { CombatEngine, CombatRequest, GameTransition } from '../types/combatEngine';
import type { MapTravelTarget } from '../types/game';
import type { CombatCatalog, MatchCommand, SharedMatch } from '../types/sharedCombat';
import { pickDiscipline, type DisciplineDraft } from './disciplineDraft';
import { createEncounterDraft, pickEncounterOpponentDiscipline } from './encounterDraft';
import { localCombatEngine, mapCombatUpdate } from './localCombatEngine';
import { MONSTER_CATALOG } from './monsterCatalog';
import { createMonsterRoster } from './monsterFactory';
import { createRandomStream } from './randomStream';
import { createSharedAdventure, finishAdventureEncounter, finishAdventureReward, revealAdventureRoad, travelInSharedAdventure, type SharedAdventure } from './sharedAdventure';
import { BALANCE_CATALOG_VERSION, SHARED_COMBAT_CATALOG as catalog } from './sharedCombatCatalog';
export { createRandomStream } from './randomStream';

export interface RewardSelection {
  offerId: string | null;
  replacementId: string | null;
}

export interface AdventureSession {
  run: SharedAdventure;
  draft: DisciplineDraft | null;
  match: SharedMatch | null;
  randomState: number;
  reward: RewardSelection;
}

export type AdventureAction =
  | { type: 'travel'; target: MapTravelTarget }
  | { type: 'pick'; disciplineId: string }
  | { type: 'opponent-draft-pick' }
  | { type: 'start-match' }
  | { type: 'combat'; command: MatchCommand }
  | { type: 'opponent-step' }
  | { type: 'offer'; id: string }
  | { type: 'replacement'; id: string }
  | { type: 'confirm-reward' | 'skip-reward' };

const cards: CombatCatalog['cards'] = catalog.cards;
const emptyReward: RewardSelection = { offerId: null, replacementId: null };

export function createAdventureSession(seed = Math.floor(Math.random() * 2 ** 32)): AdventureSession {
  return { run: createSharedAdventure(), draft: null, match: null, randomState: seed >>> 0, reward: emptyReward };
}

export function discoverAdventureRoad(session: AdventureSession, target: Extract<MapTravelTarget, { kind: 'road' }>) {
  const random = createRandomStream(session.randomState);
  const discovery = revealAdventureRoad(session.run, target, random.next);
  return discovery ? {
    session: { ...session, run: discovery.run, randomState: random.getState() },
    arrivalTarget: discovery.arrivalTarget,
  } : null;
}

export function getRewardReplacements(run: Pick<SharedAdventure, 'roster' | 'offers'>, offerId: string | null) {
  if (!offerId || !run.offers.includes(offerId)) return [];
  const disciplineId = cards[offerId]?.disciplineId;
  return run.roster.disciplines.find((group) => group.disciplineId === disciplineId)?.cards ?? [];
}

type OnMatchCompleted = (match: SharedMatch, encounterId: string, monsterId: string, randomState: number) => void;

interface AdventureCombatOptions {
  combatEngine?: CombatEngine;
  signal?: AbortSignal;
  onMatchCompleted?: OnMatchCompleted;
}

type AdventureCombatAction = Extract<AdventureAction, { type: 'start-match' | 'combat' | 'opponent-step' }>;

function updateCombat(
  session: AdventureSession, action: AdventureCombatAction,
  { combatEngine = localCombatEngine, signal, onMatchCompleted }: AdventureCombatOptions,
): GameTransition<AdventureSession> {
  const { run, draft, match: previous, randomState } = session;
  const encounter = run.map.activeEncounter;
  if (run.phase !== 'encounter' || !encounter || !draft || draft.activeSeat !== null) return session;

  const monster = MONSTER_CATALOG[encounter.monsterId];
  let request: CombatRequest;
  if (action.type === 'start-match') {
    if (previous) return session;
    request = { type: 'start-match', randomState, rules: LINE_CONTROL_RULES, entries: {
      player: { roster: run.roster, draftedDisciplines: draft.picked.player },
      opponent: { roster: createMonsterRoster(monster), draftedDisciplines: draft.picked.opponent },
    } };
  } else {
    if (!previous || previous.result) return session;
    if (action.type === 'opponent-step') {
      if (previous.activeSeat !== 'opponent') return session;
      const tactics = monster.sharedCombat.difficulty === 'introductory' ? 0.5 : 1.25;
      request = { type: 'opponent-step', randomState, match: previous, policy: { type: 'encounter', tactics } };
    } else {
      if (action.command.seat !== 'player' || previous.activeSeat !== 'player') return session;
      request = { type: 'command', randomState, match: previous, command: action.command };
    }
  }

  return mapCombatUpdate(combatEngine(request, signal), (update) => {
    if (!update || signal?.aborted) return session;
    const match = !previous && !update.match.lineControl && import.meta.env.DEV
      ? { ...update.match, balanceStart: { seed: randomState, catalogVersion: BALANCE_CATALOG_VERSION } }
      : update.match;
    if (!match.result) return { ...session, match, randomState: update.randomState };

    const random = createRandomStream(update.randomState);
    const nextRun = finishAdventureEncounter(run, encounter.id, match, random.next);
    onMatchCompleted?.(match, encounter.id, monster.id, update.randomState);
    return { ...session, run: nextRun, match: nextRun.phase === 'map' ? null : match,
      draft: nextRun.phase === 'encounter' ? draft : null, randomState: random.getState() };
  });
}

export function advanceAdventure(session: AdventureSession, action: AdventureAction): AdventureSession;
export function advanceAdventure(
  session: AdventureSession, action: AdventureAction, options: AdventureCombatOptions,
): GameTransition<AdventureSession>;
export function advanceAdventure(
  session: AdventureSession, action: AdventureAction, options: AdventureCombatOptions = {},
): GameTransition<AdventureSession> {
  const { run, draft, reward } = session;
  switch (action.type) {
    case 'travel': {
      if (run.phase !== 'map') return session;
      const random = createRandomStream(session.randomState);
      const nextRun = travelInSharedAdventure(run, action.target, random.next);
      const encounter = nextRun.map.activeEncounter;
      return { ...session, run: nextRun, randomState: random.getState(), draft: encounter
        ? createEncounterDraft(encounter.monsterId, undefined, run.roster).draft : null };
    }
    case 'pick':
    case 'opponent-draft-pick': {
      const encounter = run.map.activeEncounter;
      if (run.phase !== 'encounter' || !draft || !encounter || session.match) return session;
      const next = action.type === 'pick'
        ? pickDiscipline(draft, 'player', action.disciplineId)
        : pickEncounterOpponentDiscipline(draft, MONSTER_CATALOG[encounter.monsterId]);
      return next === draft ? session : { ...session, draft: next };
    }
    case 'start-match':
    case 'combat':
    case 'opponent-step':
      return updateCombat(session, action, options);
    case 'offer':
      return run.phase === 'reward' && run.offers.includes(action.id) && action.id !== reward.offerId
        ? { ...session, reward: { offerId: action.id, replacementId: null } } : session;
    case 'replacement':
      return run.phase === 'reward' && getRewardReplacements(run, reward.offerId).some(({ id }) => id === action.id)
        ? { ...session, reward: { ...reward, replacementId: action.id } } : session;
    case 'confirm-reward':
    case 'skip-reward': {
      const { offerId, replacementId } = reward;
      if (action.type === 'confirm-reward' && (!offerId || !replacementId)) return session;
      const nextRun = finishAdventureReward(run, action.type === 'confirm-reward' && offerId && replacementId
        ? { offerId, replacementId } : undefined);
      return nextRun === run ? session : { ...session, run: nextRun, draft: null, match: null, reward: emptyReward };
    }
  }
}
