import type { BoardPosition, CombatCatalog, MatchCommand, SharedMatch } from '../types/sharedCombat';
import { canDrawMatchCard, getLegalPlacementPositions } from './sharedCombat';
import { getPendingTargetPositions, matchesCardTarget } from './sharedCombatEffects';

function targetValue(match: SharedMatch, { row, column }: BoardPosition): number {
  const cell = match.board[row][column];
  return cell ? cell.power * 2 + cell.shield : 0;
}

function placementValue(match: SharedMatch, cardId: string, position: BoardPosition, catalog: CombatCatalog, tactics: number): number {
  const card = catalog.cards[match.cards[cardId].definitionId];
  const existing = match.board[position.row][position.column];
  let value = card.power * 2 + card.shield;
  if (existing && match.cards[existing.cardId].owner === 'player') value += targetValue(match, position) * tactics;
  if (card.cast?.type === 'self-damage') value -= card.cast.amount * 2;

  const effect = card.cast;
  if (effect?.type !== 'destroy' && effect?.type !== 'return') return value;
  const filter = effect.filter ?? {};
  const candidates = match.board.flatMap((cells, row) => cells.flatMap((cell, column) => {
    const target = { row, column };
    if (!cell || (row === position.row && column === position.column)
      || (filter.adjacent && Math.max(Math.abs(row - position.row), Math.abs(column - position.column)) !== 1)
      || !matchesCardTarget(match, 'opponent', target, filter, catalog)) return [];
    const benefit = targetValue(match, target);
    return [match.cards[cell.cardId].owner === 'player' ? benefit : -benefit];
  }));
  if (effect.type === 'return' || effect.selection === 'manual') return value + Math.max(0, ...candidates) * tactics;
  const total = candidates.reduce((sum, benefit) => sum + benefit, 0);
  return value + (effect.selection === 'all' ? total : total / Math.max(1, candidates.length)) * tactics;
}

export function chooseSharedOpponentCommand(match: SharedMatch, catalog: CombatCatalog, tactics = 1): MatchCommand {
  if (match.pendingTarget) {
    const positions = getPendingTargetPositions(match, catalog);
    const position = positions.reduce((best, next) => {
      const score = (target: BoardPosition) => {
        const card = match.board[target.row][target.column]!;
        return targetValue(match, target) * (match.cards[card.cardId].owner === 'player' ? 1 : -1);
      };
      return score(next) > score(best) ? next : best;
    });
    return { type: 'select-target', seat: 'opponent', position };
  }

  let best: { cardId: string; position: BoardPosition; value: number } | undefined;
  for (const cardId of match.sides.opponent.hand) {
    for (const position of getLegalPlacementPositions(match, 'opponent', cardId, catalog)) {
      const value = placementValue(match, cardId, position, catalog, tactics);
      if (!best || best.value < value) best = { cardId, position, value };
    }
  }
  if (best && best.value >= 0) return { type: 'place-card', seat: 'opponent', cardId: best.cardId, position: best.position };
  if (match.sides.opponent.hand.length < match.rules.handLimit && canDrawMatchCard(match, 'opponent')) {
    return { type: 'draw-card', seat: 'opponent' };
  }
  return { type: 'end-turn', seat: 'opponent' };
}
