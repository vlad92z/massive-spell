import type { BoardPosition, CardTargetFilter, CombatCatalog, EffectSource, MatchRules, MatchSeat, SharedMatch } from '../types/sharedCombat';

export const BASE_FOCUS = 5;
export const DRAW_FOCUS_COST = 1;
export const PLAY_FOCUS_COST = 2;

export const DEFAULT_MATCH_RULES = {
  rows: 4,
  columns: 4,
  firstSeat: 'player',
  firstTurnFocus: 3,
  openingHandSize: 5,
  handLimit: 6,
  skipOpeningAttack: false,
  roundLimit: 40,
  timeoutOutcome: 'defeat',
  simultaneousDefeatOutcome: 'defeat',
} as const satisfies MatchRules;

export function canAct(match: SharedMatch, seat: MatchSeat): boolean {
  return match.result === null && match.pendingTarget === null && match.activeSeat === seat;
}

export function canPlayFromHand(match: SharedMatch, seat: MatchSeat, cardId: string): boolean {
  return canAct(match, seat) && match.sides[seat].focus >= PLAY_FOCUS_COST
    && match.cards[cardId]?.owner === seat && match.sides[seat].hand.includes(cardId);
}

export function canDrawMatchCard(match: SharedMatch, seat: MatchSeat): boolean {
  const side = match.sides[seat];
  return canAct(match, seat) && side.focus >= DRAW_FOCUS_COST
    && (side.drawPile.length > 0 || side.discardPile.length > 0);
}

export function getLegalPlacementPositions(match: SharedMatch, seat: MatchSeat, cardId: string, catalog: CombatCatalog): BoardPosition[] {
  if (!canPlayFromHand(match, seat, cardId)) return [];
  const { consume } = catalog.cards[match.cards[cardId].definitionId];
  return match.board.flatMap((cells, row) => cells.flatMap((cell, column) => {
    const position = { row, column };
    return (consume ? matchesCardTarget(match, seat, position, consume, catalog) : cell === null) ? [position] : [];
  }));
}

export function getBoardPower(match: SharedMatch, seat: MatchSeat): number {
  return match.board.flat().reduce((total, cell) => (
    cell && match.cards[cell.cardId]?.owner === seat ? total + cell.power : total
  ), 0);
}

export function matchesCardTarget(
  match: SharedMatch, seat: MatchSeat, position: BoardPosition, filter: CardTargetFilter, catalog: CombatCatalog,
): boolean {
  const cell = match.board[position.row]?.[position.column];
  if (!cell) return false;

  const instance = match.cards[cell.cardId];
  if (filter.owner && (instance.owner === seat) !== (filter.owner === 'friendly')) return false;
  if (filter.disciplineId && catalog.cards[instance.definitionId].disciplineId !== filter.disciplineId) return false;
  const { minPower, maxPower } = filter;
  return (!minPower || (minPower.inclusive ? cell.power >= minPower.value : cell.power > minPower.value))
    && (!maxPower || (maxPower.inclusive ? cell.power <= maxPower.value : cell.power < maxPower.value));
}

export function getEffectTargets(
  match: SharedMatch, { seat, sourceId, origin }: EffectSource, filter: CardTargetFilter & { adjacent?: boolean }, catalog: CombatCatalog,
): BoardPosition[] {
  return match.board.flatMap((cells, row) => cells.flatMap((cell, column) => {
    if (!cell || cell.cardId === sourceId) return [];
    if (filter.adjacent && Math.max(Math.abs(row - origin.row), Math.abs(column - origin.column)) !== 1) return [];

    const position = { row, column };
    return matchesCardTarget(match, seat, position, filter, catalog) ? [position] : [];
  }));
}

export function getPendingTargetPositions(match: SharedMatch, catalog: CombatCatalog): BoardPosition[] {
  const pending = match.pendingTarget;
  return pending ? getEffectTargets(match, pending, pending.effect.filter ?? {}, catalog) : [];
}
