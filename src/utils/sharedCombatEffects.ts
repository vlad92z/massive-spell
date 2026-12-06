import type {
  BoardPosition, CardTargetFilter, CastEffect, CombatCatalog, CombatLogEvent, MatchSeat, PassiveTrigger,
  PendingDestroy, PlacedCard, RemovalReason, RemovedCard, SharedMatch,
} from '../types/sharedCombat';

type EffectSource = Pick<PendingDestroy, 'seat' | 'sourceId' | 'origin'>;

export interface EffectResolution {
  catalog: CombatCatalog;
  random: () => number;
  events: CombatLogEvent[];
  actionNumber: number;
}

interface QueuedOverload {
  card: RemovedCard;
  removalEventId: string;
}

export function recordCombatEvent(resolution: EffectResolution, event: CombatLogEvent): string {
  resolution.events.push(event);
  return `${resolution.actionNumber}.${resolution.events.length}`;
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
  match: SharedMatch, targets: readonly BoardPosition[], reason: RemovalReason,
  resolution: EffectResolution, parentEventId: string, sourceId?: string,
) {
  const board = match.board.map((row) => [...row]);
  const playerDiscard = [...match.sides.player.discardPile];
  const opponentDiscard = [...match.sides.opponent.discardPile];
  const removed: QueuedOverload[] = [];

  for (const position of targets) {
    const cell = board[position.row][position.column];
    if (!cell) continue;

    const card = { ...cell, owner: match.cards[cell.cardId].owner, position, reason };
    board[position.row][position.column] = null;
    const discard = card.owner === 'player' ? playerDiscard : opponentDiscard;
    discard.push(card.cardId);
    const removalEventId = recordCombatEvent(resolution, {
      type: 'card-removed', ...card, parentEventId, ...(sourceId === undefined ? {} : { sourceId }),
    });
    removed.push({ card, removalEventId });
  }

  return {
    match: {
      ...match, board, sides: {
        player: { ...match.sides.player, discardPile: playerDiscard },
        opponent: { ...match.sides.opponent, discardPile: opponentDiscard },
      },
    },
    removed,
  };
}

function replaceCell(match: SharedMatch, position: BoardPosition, card: PlacedCard): SharedMatch {
  const board = [...match.board];
  const row = [...board[position.row]];
  row[position.column] = card;
  board[position.row] = row;
  return { ...match, board };
}

function changeSourcePower(
  match: SharedMatch, { sourceId, origin }: EffectSource, amount: number, resolution: EffectResolution, parentEventId: string,
): SharedMatch {
  const cell = match.board[origin.row]?.[origin.column];
  if (!cell || cell.cardId !== sourceId || amount === 0) return match;
  const power = Math.max(0, cell.power + amount);
  recordCombatEvent(resolution, { type: 'power-changed', cardId: sourceId, amount: power - cell.power, power, parentEventId });
  return replaceCell(match, origin, { ...cell, power });
}

function grantShield(
  match: SharedMatch, { seat, sourceId, origin }: EffectSource, effect: Extract<CastEffect, { type: 'grant-shield' }>,
  resolution: EffectResolution, parentEventId: string,
): SharedMatch {
  const candidates = match.board.flatMap((cells, row) => cells.flatMap((cell, column) => {
    if (!cell || match.cards[cell.cardId].owner !== seat) return [];
    if (effect.target === 'self' && cell.cardId !== sourceId) return [];
    if (effect.adjacent && Math.max(Math.abs(row - origin.row), Math.abs(column - origin.column)) !== 1) return [];
    return [{ position: { row, column }, cell }];
  }));
  const target = candidates.reduce<(typeof candidates)[number] | undefined>(
    (lowest, next) => !lowest || next.cell.shield < lowest.cell.shield ? next : lowest, undefined,
  );
  if (!target) {
    recordCombatEvent(resolution, { type: 'no-effect-targets', cardId: sourceId, effect: 'grant-shield', parentEventId });
    return match;
  }

  const { position, cell } = target;
  const shield = cell.shield + effect.amount;
  recordCombatEvent(resolution, {
    type: 'shield-granted', cardId: cell.cardId, position, amount: effect.amount, shield, parentEventId,
  });
  return replaceCell(match, position, { ...cell, shield });
}

function applyDestroyBonus(match: SharedMatch, pending: PendingDestroy, resolution: EffectResolution): SharedMatch {
  return changeSourcePower(
    match, pending, pending.destroyed * (pending.effect.powerPerDestroyed ?? 0), resolution, pending.parentEventId,
  );
}

function resolveEffect(
  match: SharedMatch, source: EffectSource, effect: CastEffect, resolution: EffectResolution, parentEventId: string,
): SharedMatch {
  if (effect.type === 'gain-power') return changeSourcePower(match, source, effect.amount, resolution, parentEventId);
  if (effect.type === 'grant-shield') return grantShield(match, source, effect, resolution, parentEventId);

  const pending = {
    ...source, effect, remaining: effect.selection === 'all' ? 0 : effect.count, destroyed: 0, parentEventId,
  };
  const candidates = getDestroyTargets(match, pending, resolution.catalog);
  if (candidates.length === 0) {
    recordCombatEvent(resolution, { type: 'no-destroy-targets', cardId: source.sourceId, parentEventId });
    return match;
  }
  if (effect.selection === 'manual') return { ...match, pendingDestroy: pending };

  const targets = effect.selection === 'all' ? candidates : [];
  if (effect.selection === 'random') {
    while (targets.length < effect.count && candidates.length > 0) {
      const roll = resolution.random();
      if (!(roll >= 0 && roll < 1)) throw new Error('Random draws must be in [0, 1)');
      targets.push(candidates.splice(Math.floor(roll * candidates.length), 1)[0]);
    }
  }
  const batch = removeEffectTargets(match, targets, 'destroy', resolution, parentEventId, source.sourceId);
  const next = resolveOverloads(batch.match, batch.removed, resolution);
  return applyDestroyBonus(next, { ...pending, destroyed: batch.removed.length }, resolution);
}

export function triggerMatchEffect(
  match: SharedMatch, source: EffectSource, effect: CastEffect, trigger: 'cast' | PassiveTrigger,
  resolution: EffectResolution, parentEventId?: string,
): SharedMatch {
  const eventId = recordCombatEvent(resolution, {
    type: 'effect-triggered', cardId: source.sourceId, position: source.origin, trigger,
    ...(parentEventId === undefined ? {} : { parentEventId }),
  });
  return resolveEffect(match, source, effect, resolution, eventId);
}

export function resolveOverloads(match: SharedMatch, removed: readonly QueuedOverload[], resolution: EffectResolution): SharedMatch {
  let current = match;
  for (const { card, removalEventId } of removed) {
    const passive = resolution.catalog.cards[current.cards[card.cardId].definitionId].passive;
    if (passive?.trigger !== 'overload') continue;

    current = triggerMatchEffect(
      current, { seat: card.owner, sourceId: card.cardId, origin: card.position }, passive.effect,
      'overload', resolution, removalEventId,
    );
  }
  return current;
}

export function resolveTimedPassives(
  match: SharedMatch, seat: MatchSeat, trigger: 'start-turn' | 'end-turn', resolution: EffectResolution,
): SharedMatch {
  let current = match;
  match.board.forEach((cells, row) => cells.forEach((cell, column) => {
    if (!cell || current.board[row][column]?.cardId !== cell.cardId) return;
    const instance = current.cards[cell.cardId];
    const passive = resolution.catalog.cards[instance.definitionId].passive;
    if (instance.owner !== seat || passive?.trigger !== trigger) return;

    current = triggerMatchEffect(
      current, { seat, sourceId: instance.id, origin: { row, column } }, passive.effect, trigger, resolution,
    );
  }));
  return current;
}

export function resolveDestroySelection(
  match: SharedMatch, seat: MatchSeat, position: BoardPosition, resolution: EffectResolution,
): SharedMatch {
  const pending = match.pendingDestroy;
  if (match.result || pending?.seat !== seat || match.activeSeat !== seat) return match;
  if (!getDestroyTargets(match, pending, resolution.catalog).some(({ row, column }) => row === position.row && column === position.column)) {
    return match;
  }

  const batch = removeEffectTargets(match, [position], 'destroy', resolution, pending.parentEventId, pending.sourceId);
  const next = resolveOverloads(batch.match, batch.removed, resolution);
  const progress = { ...pending, remaining: pending.remaining - 1, destroyed: pending.destroyed + batch.removed.length };
  return progress.remaining > 0 && getDestroyTargets(next, progress, resolution.catalog).length > 0
    ? { ...next, pendingDestroy: progress }
    : applyDestroyBonus({ ...next, pendingDestroy: null }, progress, resolution);
}
