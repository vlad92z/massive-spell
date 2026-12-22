import type { CombatCatalog, MatchCommand, MatchSeat, SharedMatch } from '../types/sharedCombat';
import { applyMatchCommand } from './sharedCombat';
import { getLegalPlacementPositions, getLineControl, getPendingTargetPositions } from './sharedCombatQueries';

function* legalMoves(match: SharedMatch, seat: MatchSeat, catalog: CombatCatalog): Generator<MatchCommand> {
  if (match.pendingTarget) {
    for (const position of getPendingTargetPositions(match, catalog)) yield { type: 'select-target', seat, position };
    return;
  }
  const seen = new Set<string>();
  for (const cardId of match.sides[seat].hand) {
    const { definitionId } = match.cards[cardId];
    if (seen.has(definitionId)) continue;
    seen.add(definitionId);
    for (const position of getLegalPlacementPositions(match, seat, cardId, catalog)) {
      yield { type: 'place-card', seat, cardId, position };
    }
  }
}

export function chooseLineControlCommand(match: SharedMatch, catalog: CombatCatalog): MatchCommand {
  const seat = match.activeSeat;
  const other = seat === 'player' ? 'opponent' : 'player';
  let best: MatchCommand = { type: 'end-turn', seat };
  let bestScore = -Infinity;
  const previewRandom = () => 0.5;

  function score(state: SharedMatch): number {
    if (state.result) return state.result.winner === seat ? Infinity : state.result.winner === other ? -Infinity : 0;
    if (state.pendingTarget) {
      let value = -Infinity;
      for (const command of legalMoves(state, seat, catalog)) {
        value = Math.max(value, score(applyMatchCommand(state, command, catalog, previewRandom, 'preview')));
      }
      return value;
    }
    const { points, rows, columns } = getLineControl(state);
    const margins = [...rows, ...columns].reduce((total, line) => {
      const margin = line[seat] - line[other];
      return total + margin / (Math.abs(margin) + 4);
    }, 0);
    return 3 * (points[seat] - points[other]) + margins
      + 0.25 * (state.sides[seat].hand.length - state.sides[other].hand.length);
  }

  for (const command of legalMoves(match, seat, catalog)) {
    const value = score(applyMatchCommand(match, command, catalog, previewRandom, 'preview'));
    if (best.type === 'end-turn' || value > bestScore) {
      best = command;
      bestScore = value;
    }
    if (value === Infinity) break;
  }
  return best;
}
