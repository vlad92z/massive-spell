import { chooseLineControlCommand } from './lineControlOpponent';
import type { CombatRequest, CombatUpdate, GameTransition } from '../types/combatEngine';
import { createRandomStream } from './randomStream';
import { applyMatchCommand, createSharedMatch } from './sharedCombat';
import { LINE_CONTROL_CATALOG, SHARED_COMBAT_CATALOG } from './sharedCombatCatalog';
import { chooseSharedOpponentCommand } from './sharedCombatOpponent';
import { chooseTurnSearchCommand } from './sharedCombatTurnSearch';

export function localCombatEngine(request: CombatRequest): CombatUpdate {
  const random = createRandomStream(request.randomState);
  if (request.type === 'start-match') {
    const catalog = request.rules?.objective === 'line-control' ? LINE_CONTROL_CATALOG : SHARED_COMBAT_CATALOG;
    const match = createSharedMatch(request.entries, catalog, random.next, request.rules);
    return { match, randomState: random.getState() };
  }

  const { match } = request;
  const catalog = match.lineControl ? LINE_CONTROL_CATALOG : SHARED_COMBAT_CATALOG;
  if (match.result) return null;
  const seat = request.type === 'command' ? request.command.seat : 'opponent';
  if (match.activeSeat !== seat) return null;

  const command = request.type === 'command' ? request.command
    : match.lineControl ? chooseLineControlCommand(match, catalog)
      : request.policy.type === 'turn-search' ? chooseTurnSearchCommand(match, catalog)
      : chooseSharedOpponentCommand(match, catalog, request.policy.tactics);
  const next = applyMatchCommand(match, command, catalog, random.next);
  return next === match ? null : { match: next, randomState: random.getState() };
}

export function mapCombatUpdate<State>(
  update: GameTransition<CombatUpdate>, apply: (update: CombatUpdate) => State,
): GameTransition<State> {
  return update && 'then' in update ? update.then(apply) : apply(update);
}
