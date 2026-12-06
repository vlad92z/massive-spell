import type {
  BoardPosition, CardTargetFilter, CastEffect, CombatCatalog, CombatLogEvent, MatchSeat, PendingDestroy, SharedMatch,
} from '../types/sharedCombat';

type EffectSource = Pick<PendingDestroy, 'seat' | 'sourceId' | 'origin'>;
type RemovalCause = 'consume' | 'destroy';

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

function getDestroyTargets(match: SharedMatch, pending: PendingDestroy, catalog: CombatCatalog): BoardPosition[] {
  const { seat, sourceId, origin, effect: { filter = {} } } = pending;
  return match.board.flatMap((cells, row) => cells.flatMap((cell, column) => {
    if (!cell || cell.cardId === sourceId) return [];
    if (filter.adjacent && Math.max(Math.abs(row - origin.row), Math.abs(column - origin.column)) !== 1) return [];

    const position = { row, column };
    return matchesCardTarget(match, seat, position, filter, catalog) ? [position] : [];
  }));
}

export function getPendingDestroyPositions(match: SharedMatch, catalog: CombatCatalog): BoardPosition[] {
  return match.pendingDestroy ? getDestroyTargets(match, match.pendingDestroy, catalog) : [];
}

export function removeEffectTargets(
  match: SharedMatch, targets: readonly BoardPosition[], sourceId: string, reason: RemovalCause, events: CombatLogEvent[],
): SharedMatch {
  const board = match.board.map((row) => [...row]);
  const playerDiscard = [...match.sides.player.discardPile];
  const opponentDiscard = [...match.sides.opponent.discardPile];

  for (const position of targets) {
    const card = board[position.row][position.column];
    if (!card) continue;
    board[position.row][position.column] = null;
    const discard = match.cards[card.cardId].owner === 'player' ? playerDiscard : opponentDiscard;
    discard.push(card.cardId);
    events.push({ type: 'card-removed', cardId: card.cardId, position, reason, sourceId });
  }

  return {
    ...match, board, sides: {
      player: { ...match.sides.player, discardPile: playerDiscard },
      opponent: { ...match.sides.opponent, discardPile: opponentDiscard },
    },
  };
}

function changeSourcePower(match: SharedMatch, { sourceId, origin }: EffectSource, amount: number, events: CombatLogEvent[]): SharedMatch {
  const cell = match.board[origin.row]?.[origin.column];
  if (!cell || cell.cardId !== sourceId || amount === 0) return match;

  const power = Math.max(0, cell.power + amount);
  const board = [...match.board];
  const row = [...board[origin.row]];
  row[origin.column] = { ...cell, power };
  board[origin.row] = row;
  events.push({ type: 'power-changed', cardId: sourceId, amount: power - cell.power, power });
  return { ...match, board };
}

function completeDestroy(match: SharedMatch, pending: PendingDestroy, events: CombatLogEvent[]): SharedMatch {
  const next = { ...match, pendingDestroy: null };
  return changeSourcePower(next, pending, pending.destroyed * (pending.effect.powerPerDestroyed ?? 0), events);
}

export function resolveCastEffect(
  match: SharedMatch, source: EffectSource, effect: CastEffect, catalog: CombatCatalog, random: () => number, events: CombatLogEvent[],
): SharedMatch {
  if (effect.type === 'gain-power') return changeSourcePower(match, source, effect.amount, events);

  const pending = { ...source, effect, remaining: effect.selection === 'all' ? 0 : effect.count, destroyed: 0 };
  const candidates = getDestroyTargets(match, pending, catalog);
  if (candidates.length === 0) {
    events.push({ type: 'no-destroy-targets', cardId: source.sourceId });
    return match;
  }
  if (effect.selection === 'manual') return { ...match, pendingDestroy: pending };

  const targets = effect.selection === 'all' ? candidates : [];
  if (effect.selection === 'random') {
    while (targets.length < effect.count && candidates.length > 0) {
      const roll = random();
      if (!(roll >= 0 && roll < 1)) throw new Error('Random draws must be in [0, 1)');
      targets.push(candidates.splice(Math.floor(roll * candidates.length), 1)[0]);
    }
  }
  const next = removeEffectTargets(match, targets, source.sourceId, 'destroy', events);
  return completeDestroy(next, { ...pending, destroyed: targets.length }, events);
}

export function resolveDestroySelection(
  match: SharedMatch, seat: MatchSeat, position: BoardPosition, catalog: CombatCatalog, events: CombatLogEvent[],
): SharedMatch {
  const pending = match.pendingDestroy;
  if (match.result || pending?.seat !== seat || match.activeSeat !== seat) return match;
  if (!getDestroyTargets(match, pending, catalog).some(({ row, column }) => row === position.row && column === position.column)) {
    return match;
  }

  const next = removeEffectTargets(match, [position], pending.sourceId, 'destroy', events);
  const progress = { ...pending, remaining: pending.remaining - 1, destroyed: pending.destroyed + 1 };
  return progress.remaining > 0 && getDestroyTargets(next, progress, catalog).length > 0
    ? { ...next, pendingDestroy: progress }
    : completeDestroy(next, progress, events);
}
