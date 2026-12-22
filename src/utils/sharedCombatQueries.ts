import type { BoardPosition, CardTargetFilter, CombatCatalog, EffectSource, MatchRules, MatchSeat, SharedMatch } from '../types/sharedCombat';

export const BASE_FOCUS = 6;
export const DRAW_FOCUS_COST = 1;
export const PLAY_FOCUS_COST = 3;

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

export const LINE_CONTROL_RULES = {
  objective: 'line-control',
  openingHandSize: 3,
} as const satisfies Partial<MatchRules>;

export const LINES_TO_WIN = 5;

export function getLineControl({ board, cards, rules }: SharedMatch) {
  const createTotals = () => ({ player: 0, opponent: 0 });
  const rows = Array.from({ length: rules.rows }, createTotals);
  const columns = Array.from({ length: rules.columns }, createTotals);
  board.forEach((cells, row) => cells.forEach((cell, column) => {
    if (!cell) return;
    const { owner } = cards[cell.cardId];
    rows[row][owner] += cell.power;
    columns[column][owner] += cell.power;
  }));
  const points = createTotals();
  for (const line of [...rows, ...columns]) {
    if (line.player > line.opponent) points.player += 1;
    if (line.opponent > line.player) points.opponent += 1;
  }
  return { rows, columns, points };
}

export function canAct(match: SharedMatch, seat: MatchSeat): boolean {
  return match.result === null && match.pendingTarget === null && match.activeSeat === seat;
}

export function canPlayFromHand(match: SharedMatch, seat: MatchSeat, cardId: string): boolean {
  return canAct(match, seat) && (match.lineControl || match.sides[seat].focus >= PLAY_FOCUS_COST)
    && match.cards[cardId]?.owner === seat && match.sides[seat].hand.includes(cardId);
}

export function canDrawMatchCard(match: SharedMatch, seat: MatchSeat): boolean {
  const side = match.sides[seat];
  return !match.lineControl && canAct(match, seat) && side.focus >= DRAW_FOCUS_COST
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

export function mustPassTurn(match: SharedMatch, seat: MatchSeat, catalog: CombatCatalog): boolean {
  return !!match.lineControl && canAct(match, seat)
    && !match.sides[seat].hand.some((cardId) => getLegalPlacementPositions(match, seat, cardId, catalog).length > 0);
}

export function getBoardPower(match: SharedMatch, seat: MatchSeat): number {
  return getBoardStat(match, seat, 'power');
}

export function getBoardShield(match: SharedMatch, seat: MatchSeat): number {
  return getBoardStat(match, seat, 'shield');
}

function getBoardStat(match: SharedMatch, seat: MatchSeat, stat: 'power' | 'shield'): number {
  let total = 0;
  for (const row of match.board) {
    for (const cell of row) {
      if (cell && match.cards[cell.cardId]?.owner === seat) total += cell[stat];
    }
  }
  return total;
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
