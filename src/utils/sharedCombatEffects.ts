import type {
  BoardPosition, CardTargetFilter, CastEffect, CombatCatalog, CombatLogEvent, EffectSource, MatchResult, MatchSeat, PassiveTrigger,
  PendingDestroy, PlacedCard, RemovalReason, RemovedCard, SharedMatch,
} from '../types/sharedCombat';

import { allocateSharedBoardShields } from './shield';
import { drawMatchCard, randomIndex } from './sharedCombatCards';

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

function getEffectTargets(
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

export function getHealthResult(match: SharedMatch): MatchResult | null {
  const playerDefeated = match.sides.player.health === 0;
  if (match.sides.opponent.health === 0) {
    return { reason: 'health', winner: playerDefeated ? (match.rules.simultaneousDefeatOutcome === 'draw' ? null : 'opponent') : 'player' };
  }
  return playerDefeated ? { reason: 'health', winner: 'opponent' } : null;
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

function drawCards(match: SharedMatch, seat: MatchSeat, amount: number, resolution: EffectResolution, parentEventId: string): SharedMatch {
  const before = match.sides[seat];
  let side = before;
  let drawn = 0;
  while (drawn < amount && (side.drawPile.length > 0 || side.discardPile.length > 0)) {
    side = drawMatchCard(side, match.rules.handLimit, resolution.random);
    drawn += 1;
  }
  recordCombatEvent(resolution, { type: 'cards-drawn', seat, amount: drawn, overflow: drawn - (side.hand.length - before.hand.length), parentEventId });
  return { ...match, sides: { ...match.sides, [seat]: side } };
}

function discardRandom(match: SharedMatch, seat: MatchSeat, amount: number, resolution: EffectResolution, parentEventId: string): SharedMatch {
  const side = match.sides[seat];
  const hand = [...side.hand];
  const discardPile = [...side.discardPile];
  const count = Math.min(amount, hand.length);
  for (let i = 0; i < count; i += 1) discardPile.push(hand.splice(randomIndex(hand.length, resolution.random), 1)[0]);
  recordCombatEvent(resolution, { type: 'cards-discarded', seat, amount: count, parentEventId });
  return { ...match, sides: { ...match.sides, [seat]: { ...side, hand, discardPile } } };
}

function healSide(match: SharedMatch, seat: MatchSeat, amount: number, resolution: EffectResolution, parentEventId: string): SharedMatch {
  const side = match.sides[seat];
  const health = Math.min(side.health + amount, side.maxHealth);
  recordCombatEvent(resolution, { type: 'health-healed', seat, amount: health - side.health, healthLeft: health, parentEventId });
  return { ...match, sides: { ...match.sides, [seat]: { ...side, health } } };
}

function returnToHand(match: SharedMatch, position: BoardPosition, resolution: EffectResolution, parentEventId: string): SharedMatch {
  const { row, column } = position;
  const { cardId } = match.board[row][column]!;
  const { owner } = match.cards[cardId];
  const side = match.sides[owner];
  const destination = side.hand.length < match.rules.handLimit ? 'hand' : 'discard';
  const zone = destination === 'hand' ? 'hand' : 'discardPile';
  const board = [...match.board];
  const cells = [...board[row]];
  cells[column] = null;
  board[row] = cells;
  recordCombatEvent(resolution, { type: 'card-returned', cardId, owner, position, destination, parentEventId });
  return { ...match, pendingTarget: null, board, sides: { ...match.sides, [owner]: { ...side, [zone]: [...side[zone], cardId] } } };
}

function resolveEffect(
  match: SharedMatch, source: EffectSource, effect: CastEffect, resolution: EffectResolution, parentEventId: string,
): SharedMatch {
  const { seat, sourceId } = source;
  const opponent = seat === 'player' ? 'opponent' : 'player';
  switch (effect.type) {
    case 'gain-power': return changeSourcePower(match, source, effect.amount, resolution, parentEventId);
    case 'grant-shield': return grantShield(match, source, effect, resolution, parentEventId);
    case 'heal': return healSide(match, seat, effect.amount, resolution, parentEventId);
    case 'self-damage': {
      const hit = recordCombatEvent(resolution, { type: 'self-damage-committed', seat, amount: effect.amount, parentEventId });
      return resolveSharedMatchDamage(match, seat, effect.amount, resolution, hit);
    }
    case 'draw': {
      if (effect.target === 'opponent') return drawCards(match, opponent, effect.amount, resolution, parentEventId);
      const drawn = drawCards(match, seat, effect.amount, resolution, parentEventId);
      return effect.target === 'both' ? drawCards(drawn, opponent, effect.amount, resolution, parentEventId) : drawn;
    }
    case 'discard-random': return discardRandom(match, effect.target === 'self' ? seat : opponent, effect.amount, resolution, parentEventId);
    case 'return': {
      if (getEffectTargets(match, source, effect.filter, resolution.catalog).length > 0) {
        return { ...match, pendingTarget: { ...source, kind: 'return', effect, parentEventId } };
      }
      recordCombatEvent(resolution, { type: 'no-effect-targets', cardId: sourceId, effect: 'return', parentEventId });
      return match;
    }
    case 'destroy': return resolveDestroyEffect(match, source, effect, resolution, parentEventId);
  }
}

function resolveDestroyEffect(
  match: SharedMatch, source: EffectSource, effect: PendingDestroy['effect'], resolution: EffectResolution, parentEventId: string,
): SharedMatch {
  const pending: PendingDestroy = {
    ...source, kind: 'destroy', effect, remaining: effect.selection === 'all' ? 0 : effect.count, destroyed: 0, parentEventId,
  };
  const candidates = getEffectTargets(match, pending, effect.filter ?? {}, resolution.catalog);
  if (candidates.length === 0) {
    recordCombatEvent(resolution, { type: 'no-destroy-targets', cardId: source.sourceId, parentEventId });
    return match;
  }
  if (effect.selection === 'manual') return { ...match, pendingTarget: pending };

  const targets = effect.selection === 'all' ? candidates : [];
  if (effect.selection === 'random') {
    while (targets.length < effect.count && candidates.length > 0) {
      targets.push(candidates.splice(randomIndex(candidates.length, resolution.random), 1)[0]);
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
    if (getHealthResult(current) || !cell || current.board[row][column]?.cardId !== cell.cardId) return;
    const instance = current.cards[cell.cardId];
    const passive = resolution.catalog.cards[instance.definitionId].passive;
    if (instance.owner !== seat || passive?.trigger !== trigger) return;

    current = triggerMatchEffect(
      current, { seat, sourceId: instance.id, origin: { row, column } }, passive.effect, trigger, resolution,
    );
  }));
  return current;
}

export function resolveTargetSelection(
  match: SharedMatch, seat: MatchSeat, position: BoardPosition, resolution: EffectResolution,
): SharedMatch {
  const pending = match.pendingTarget;
  if (match.result || pending?.seat !== seat || match.activeSeat !== seat) return match;
  if (!getPendingTargetPositions(match, resolution.catalog).some(({ row, column }) => row === position.row && column === position.column)) {
    return match;
  }
  if (pending.kind === 'return') return returnToHand(match, position, resolution, pending.parentEventId);

  const batch = removeEffectTargets(match, [position], 'destroy', resolution, pending.parentEventId, pending.sourceId);
  const next = resolveOverloads(batch.match, batch.removed, resolution);
  const progress = { ...pending, remaining: pending.remaining - 1, destroyed: pending.destroyed + batch.removed.length };
  return progress.remaining > 0 && getEffectTargets(next, progress, progress.effect.filter ?? {}, resolution.catalog).length > 0
    ? { ...next, pendingTarget: progress }
    : applyDestroyBonus({ ...next, pendingTarget: null }, progress, resolution);
}

export function resolveSharedMatchDamage(
  match: SharedMatch, defender: MatchSeat, power: number, resolution: EffectResolution, attackEventId: string,
): SharedMatch {
  const { absorptions, remainingDamage } = allocateSharedBoardShields(match, defender, power);
  for (const absorption of absorptions) recordCombatEvent(resolution, { ...absorption, parentEventId: attackEventId });

  const broken = absorptions.filter(({ shieldLeft }) => shieldLeft === 0).map(({ position }) => position);
  const batch = broken.length ? removeEffectTargets(match, broken, 'shield-break', resolution, attackEventId) : null;
  const afterBreak = batch?.match ?? match;
  let board = afterBreak.board;
  const partial = absorptions.find(({ shieldLeft }) => shieldLeft > 0);
  if (partial) {
    const { row, column } = partial.position;
    const nextBoard = [...board];
    const cells = [...board[row]];
    cells[column] = { ...cells[column]!, shield: partial.shieldLeft };
    nextBoard[row] = cells;
    board = nextBoard;
  }

  const defenderSide = afterBreak.sides[defender];
  const amount = Math.min(defenderSide.health, remainingDamage);
  const health = defenderSide.health - amount;
  if (amount > 0) recordCombatEvent(resolution, {
    type: 'health-damaged', defender, amount, healthLeft: health, parentEventId: attackEventId,
  });
  const damaged = { ...afterBreak, board, sides: { ...afterBreak.sides, [defender]: { ...defenderSide, health } } };
  return batch ? resolveOverloads(damaged, batch.removed, resolution) : damaged;
}
