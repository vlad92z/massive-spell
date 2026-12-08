import type { MapTravelTarget } from '../types/game';
import type { CombatCatalog, MatchCommand, SharedMatch } from '../types/sharedCombat';
import type { DisciplineDraft } from './disciplineDraft';
import { createEncounterDraft, pickEncounterDiscipline } from './encounterDraft';
import { MONSTER_CATALOG } from './monsterCatalog';
import { createMonsterRoster } from './monsterFactory';
import { createSharedAdventure, finishAdventureEncounter, finishAdventureReward, revealAdventureRoad, travelInSharedAdventure, type SharedAdventure } from './sharedAdventure';
import { applyMatchCommand, createSharedMatch } from './sharedCombat';
import { BALANCE_CATALOG_VERSION, SHARED_COMBAT_CATALOG as catalog } from './sharedCombatCatalog';
import { chooseSharedOpponentCommand } from './sharedCombatOpponent';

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

type AdventureAction =
  | { type: 'travel'; target: MapTravelTarget }
  | { type: 'pick'; disciplineId: string }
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

export function createRandomStream(seed: number) {
  let state = seed;
  return {
    next: () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 2 ** 32;
    },
    getState: () => state,
  };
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

function updateCombat(session: AdventureSession, action: Extract<AdventureAction, { type: 'start-match' | 'combat' | 'opponent-step' }>, onMatchCompleted?: OnMatchCompleted): AdventureSession {
  const { run, draft } = session;
  const encounter = run.map.activeEncounter;
  if (run.phase !== 'encounter' || !encounter || !draft || draft.activeSeat !== null) return session;

  const monster = MONSTER_CATALOG[encounter.monsterId];
  const random = createRandomStream(session.randomState);
  let match: SharedMatch;
  if (action.type === 'start-match') {
    if (session.match) return session;
    match = createSharedMatch({
      player: { roster: run.roster, draftedDisciplines: draft.picked.player },
      opponent: { roster: createMonsterRoster(monster), draftedDisciplines: draft.picked.opponent },
    }, catalog, random.next);
    if (import.meta.env.DEV) match = { ...match, balanceStart: { seed: session.randomState, catalogVersion: BALANCE_CATALOG_VERSION } };
  } else {
    const previous = session.match;
    if (!previous || previous.result) return session;
    if (action.type === 'opponent-step' && previous.activeSeat !== 'opponent') return session;
    if (action.type === 'combat' && action.command.seat !== 'player') return session;
    const tactics = monster.sharedCombat.difficulty === 'introductory' ? 0.5 : 1.25;
    const command = action.type === 'opponent-step' ? chooseSharedOpponentCommand(previous, catalog, tactics) : action.command;
    match = applyMatchCommand(previous, command, catalog, random.next);
    if (match === previous) return session;
  }

  if (match.result) onMatchCompleted?.(match, encounter.id, monster.id, random.getState());
  const nextRun = match.result ? finishAdventureEncounter(run, encounter.id, match, random.next) : run;
  return { ...session, run: nextRun, match: nextRun.phase === 'map' ? null : match,
    draft: nextRun.phase === 'encounter' ? draft : null, randomState: random.getState() };
}

export function advanceAdventure(session: AdventureSession, action: AdventureAction, onMatchCompleted?: OnMatchCompleted): AdventureSession {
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
    case 'pick': {
      const encounter = run.map.activeEncounter;
      if (run.phase !== 'encounter' || !draft || !encounter || session.match) return session;
      const monster = MONSTER_CATALOG[encounter.monsterId];
      const next = pickEncounterDiscipline({ draft, player: run.roster, monster, opponent: createMonsterRoster(monster) }, action.disciplineId);
      return next.draft === draft ? session : { ...session, draft: next.draft };
    }
    case 'start-match':
    case 'combat':
    case 'opponent-step':
      return updateCombat(session, action, onMatchCompleted);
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
