import type { BoardPosition, CombatCatalog, MatchCommand, MatchSeat, SharedMatch } from '../types/sharedCombat';
import { canDrawMatchCard, getLegalPlacementPositions } from './sharedCombat';
import { getPendingTargetPositions, matchesCardTarget } from './sharedCombatEffects';

function targetValue(match: SharedMatch, { row, column }: BoardPosition): number {
  const cell = match.board[row][column];
  return cell ? cell.power * 2 : 0;
}

function placementValue(match: SharedMatch, cardId: string, position: BoardPosition, catalog: CombatCatalog, tactics: number): number {
  const card = catalog.cards[match.cards[cardId].definitionId];
  const seat = match.cards[cardId].owner;
  const existing = match.board[position.row][position.column];
  const enemy = existing && match.cards[existing.cardId].owner !== seat ? existing : null;
  let value = card.power * 2 + card.shield;
  if (enemy) value += targetValue(match, position) * tactics;
  if (card.cast?.type === 'self-damage') {
    const damage = card.cast.amount === 'consumed-power' || card.cast.amount === 'source-power' ? Math.max(0, existing?.power ?? 0) : card.cast.amount;
    const stolenPower = card.cast.amount === 'consumed-power' ? enemy?.power ?? 0 : 0;
    value += (stolenPower - damage) * 2;
  }

  const effect = card.cast;
  if (effect?.type !== 'destroy' && effect?.type !== 'return') return value;
  const filter = effect.filter ?? {};
  const candidates = match.board.flatMap((cells, row) => cells.flatMap((cell, column) => {
    const target = { row, column };
    if (!cell || (row === position.row && column === position.column)
      || (filter.adjacent && Math.max(Math.abs(row - position.row), Math.abs(column - position.column)) !== 1)
      || !matchesCardTarget(match, seat, target, filter, catalog)) return [];
    const benefit = targetValue(match, target);
    return [match.cards[cell.cardId].owner !== seat ? benefit : -benefit];
  }));
  if (effect.type === 'return' || effect.selection === 'manual') {
    const bestTarget = candidates.length > 0 ? Math.max(...candidates) : 0;
    return value + bestTarget * tactics;
  }
  const total = candidates.reduce((sum, benefit) => sum + benefit, 0);
  return value + (effect.selection === 'all' ? total : total / Math.max(1, candidates.length)) * tactics;
}

export function chooseSharedOpponentCommand(match: SharedMatch, catalog: CombatCatalog, tactics = 1, seat: MatchSeat = 'opponent'): MatchCommand {
  if (match.pendingTarget) {
    const positions = getPendingTargetPositions(match, catalog);
    const position = positions.reduce((best, next) => {
      const score = (target: BoardPosition) => {
        const card = match.board[target.row][target.column]!;
        return targetValue(match, target) * (match.cards[card.cardId].owner !== seat ? 1 : -1);
      };
      return score(next) > score(best) ? next : best;
    });
    return { type: 'select-target', seat, position };
  }

  let best: { cardId: string; position: BoardPosition; value: number } | undefined;
  for (const cardId of match.sides[seat].hand) {
    for (const position of getLegalPlacementPositions(match, seat, cardId, catalog)) {
      const value = placementValue(match, cardId, position, catalog, tactics);
      if (!best || best.value < value) best = { cardId, position, value };
    }
  }
  if (best && best.value >= 0) return { type: 'place-card', seat, cardId: best.cardId, position: best.position };
  if (match.sides[seat].hand.length < match.rules.handLimit && canDrawMatchCard(match, seat)) {
    return { type: 'draw-card', seat };
  }
  return { type: 'end-turn', seat };
}
