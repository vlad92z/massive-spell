import type {
  BoardPosition, CardTargetFilter, CombatCatalog, CombatEffect, CombatLogEvent, EffectSource, MatchResult, MatchSeat, PassiveTrigger,
  PendingDestroy, PlacedCard, RemovalReason, RemovedCard, SharedMatch,
} from '../types/sharedCombat';

import { randomIndex } from './sharedCombatCards';

export interface EffectResolution {
  catalog: CombatCatalog;
  random: () => number;
  events: CombatLogEvent[];
  actionNumber: number;
  preview?: boolean;
}

interface QueuedOverload {
  card: RemovedCard;
  removalEventId: string;
}

export function recordCombatEvent(resolution: EffectResolution, event: CombatLogEvent): string {
  if (resolution.preview) return 'preview';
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
  match: SharedMatch, targets: readonly BoardPosition[], reason: Exclude<RemovalReason, 'shield-break'>,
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

  let next: SharedMatch = {
      ...match, board, sides: {
        player: { ...match.sides.player, discardPile: playerDiscard },
        opponent: { ...match.sides.opponent, discardPile: opponentDiscard },
      },
  };
  for (const { card, removalEventId } of removed) {
    if (resolution.catalog.cards[next.cards[card.cardId].definitionId].disciplineId !== 'life') continue;
    next.board.forEach((cells, row) => cells.forEach((cell, column) => {
      if (!cell || next.board[row][column]?.cardId !== cell.cardId) return;
      const instance = next.cards[cell.cardId];
      const passive = resolution.catalog.cards[instance.definitionId].passive;
      if (passive?.trigger === 'life-destroyed') next = triggerMatchEffect(next,
        { seat: instance.owner, sourceId: instance.id, origin: { row, column } }, passive.effect, 'life-destroyed', resolution, removalEventId);
    }));
  }
  return { match: next, removed };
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
  if (match.board[origin.row]?.[origin.column]?.cardId !== sourceId) return match;
  return changeRunePower(match, origin, amount, resolution, parentEventId);
}

function changeRunePower(
  match: SharedMatch, position: BoardPosition, amount: number, resolution: EffectResolution, parentEventId: string,
): SharedMatch {
  if (amount === 0) return match;
  const cell = match.board[position.row][position.column]!;
  const power = Math.max(0, cell.power + amount);
  recordCombatEvent(resolution, { type: 'power-changed', cardId: cell.cardId, amount: power - cell.power, power, parentEventId });
  return replaceCell(match, position, { ...cell, power });
}

export function grantPlayerShield(
  match: SharedMatch, seat: MatchSeat, amount: number, resolution: EffectResolution, parentEventId: string,
): SharedMatch {
  if (amount === 0) return match;
  const side = match.sides[seat];
  const shield = side.shield + amount;
  const eventId = recordCombatEvent(resolution, { type: 'shield-granted', seat, amount, shield, parentEventId });
  let current: SharedMatch = { ...match, sides: { ...match.sides, [seat]: { ...side, shield } } };
  match.board.forEach((cells, row) => cells.forEach((cell, column) => {
    if (!cell || current.board[row][column]?.cardId !== cell.cardId) return;
    const card = current.cards[cell.cardId];
    const passive = resolution.catalog.cards[card.definitionId].passive;
    if (card.owner === seat && passive?.trigger === 'shield-gained') {
      current = triggerMatchEffect(current, { seat, sourceId: card.id, origin: { row, column } }, passive.effect, 'shield-gained', resolution, eventId);
    }
  }));
  return current;
}

function applyDestroyBonus(match: SharedMatch, pending: PendingDestroy, resolution: EffectResolution): SharedMatch {
  return changeSourcePower(
    match, pending, pending.destroyed * (pending.effect.powerPerDestroyed ?? 0), resolution, pending.parentEventId,
  );
}

function changeFocus(match: SharedMatch, seat: MatchSeat, amount: number, resolution: EffectResolution, parentEventId: string): SharedMatch {
  const side = match.sides[seat];
  const focus = Math.max(0, side.focus + amount);
  recordCombatEvent(resolution, { type: 'focus-changed', seat, amount: focus - side.focus, focus, parentEventId });
  return { ...match, sides: { ...match.sides, [seat]: { ...side, focus } } };
}

function discardRandom(match: SharedMatch, seat: MatchSeat, amount: number, resolution: EffectResolution, parentEventId: string): SharedMatch {
  const side = match.sides[seat];
  const hand = [...side.hand];
  const discardPile = [...side.discardPile];
  const count = Math.min(amount, hand.length);
  for (let i = 0; i < count; i += 1) discardPile.push(hand.splice(randomIndex(hand.length, resolution.random), 1)[0]);
  const discardEventId = recordCombatEvent(resolution, { type: 'cards-discarded', seat, amount: count, parentEventId });
  const discarded = { ...match, sides: { ...match.sides, [seat]: { ...side, hand, discardPile } } };
  return resolveDiscardPassives(discarded, count, resolution, discardEventId);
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
  return { ...match, board, sides: { ...match.sides, [owner]: { ...side, [zone]: [...side[zone], cardId] } } };
}

function resolveEffect(
  match: SharedMatch, source: EffectSource, effect: CombatEffect, resolution: EffectResolution, parentEventId: string,
): SharedMatch {
  const { seat, sourceId } = source;
  const opponent = seat === 'player' ? 'opponent' : 'player';
  switch (effect.type) {
    case 'scorch-fire': {
      const targets = match.board.flatMap((cells, row) => cells.flatMap((cell, column) => cell
        && resolution.catalog.cards[match.cards[cell.cardId].definitionId].disciplineId === 'fire' ? [{ row, column }] : []));
      const powered = targets.reduce((current, position) => changeRunePower(current, position, 1, resolution, parentEventId), match);
      if (!targets.length) return powered;
      const hit = recordCombatEvent(resolution, { type: 'self-damage-committed', seat, amount: targets.length, parentEventId });
      return resolveSharedMatchDamage(powered, seat, targets.length, resolution, hit);
    }
    case 'shield-to-power': {
      const side = match.sides[seat];
      if (!side.shield) return match;
      recordCombatEvent(resolution, { type: 'shield-lost', seat, amount: side.shield, shield: 0, parentEventId });
      return changeSourcePower({ ...match, sides: { ...match.sides, [seat]: { ...side, shield: 0 } } }, source, side.shield, resolution, parentEventId);
    }
    case 'return-highest-enemy': {
      const targets = getEffectTargets(match, source, { owner: 'enemy' }, resolution.catalog);
      if (!targets.length) {
        recordCombatEvent(resolution, { type: 'no-effect-targets', cardId: sourceId, effect: 'return', parentEventId });
        return match;
      }
      const highest = Math.max(...targets.map(({ row, column }) => match.board[row][column]!.power));
      const tied = targets.filter(({ row, column }) => match.board[row][column]!.power === highest);
      return returnToHand(match, tied.length === 1 ? tied[0] : tied[randomIndex(tied.length, resolution.random)], resolution, parentEventId);
    }
    case 'gain-power': {
      const count = effect.per === 'allied-rune'
        ? match.board.flat().filter((cell) => cell && match.cards[cell.cardId].owner === seat).length
        : 1;
      return changeSourcePower(match, source, effect.amount * count, resolution, parentEventId);
    }
    case 'grant-power': return getEffectTargets(match, source, effect.filter, resolution.catalog).reduce(
      (current, position) => changeRunePower(current, position, effect.amount, resolution, parentEventId), match,
    );
    case 'grant-shield': return grantPlayerShield(match, seat, effect.amount, resolution, parentEventId);
    case 'heal': {
      const amount = effect.amount * (effect.per === 'allied-rune'
        ? match.board.flat().filter((cell) => cell && match.cards[cell.cardId].owner === seat).length : 1);
      const healed = healSide(match, seat, amount, resolution, parentEventId);
      return effect.target === 'both' ? healSide(healed, opponent, amount, resolution, parentEventId) : healed;
    }
    case 'power-per-ally-self-damage': {
      const amount = match.board.flat().filter((cell) => cell && match.cards[cell.cardId].owner === seat).length;
      const powered = changeSourcePower(match, source, amount, resolution, parentEventId);
      if (!amount) return powered;
      const hit = recordCombatEvent(resolution, { type: 'self-damage-committed', seat, amount, parentEventId });
      return resolveSharedMatchDamage(powered, seat, amount, resolution, hit);
    }
    case 'self-damage': {
      const amount = effect.amount === 'source-power' ? match.board[source.origin.row]?.[source.origin.column]?.power ?? 0 : effect.amount;
      if (amount === 0) return match;
      const hit = recordCombatEvent(resolution, { type: 'self-damage-committed', seat, amount, parentEventId });
      return resolveSharedMatchDamage(match, seat, amount, resolution, hit);
    }
    case 'destroy-lowest-power': {
      const occupied = match.board.flatMap((cells, row) => cells.flatMap((cell, column) => cell ? [{ row, column, power: cell.power }] : []));
      if (!occupied.length) return match;
      const lowest = Math.min(...occupied.map(({ power }) => power));
      const batch = removeEffectTargets(match, occupied.filter(({ power }) => power === lowest), 'destroy', resolution, parentEventId, sourceId);
      return resolveOverloads(batch.match, batch.removed, resolution);
    }
    case 'return-self': {
      const side = match.sides[seat];
      if (!side.discardPile.includes(sourceId)) return match;
      const destination = side.hand.length < match.rules.handLimit ? 'hand' : 'discard';
      recordCombatEvent(resolution, { type: 'card-returned', cardId: sourceId, owner: seat, position: source.origin, destination, parentEventId });
      if (destination === 'discard') return match;
      return { ...match, sides: { ...match.sides, [seat]: { ...side, discardPile: side.discardPile.filter((id) => id !== sourceId), hand: [...side.hand, sourceId] } } };
    }
    case 'change-focus': {
      if (effect.target === 'opponent') return changeFocus(match, opponent, effect.amount, resolution, parentEventId);
      const changed = changeFocus(match, seat, effect.amount, resolution, parentEventId);
      return effect.target === 'both' ? changeFocus(changed, opponent, effect.amount, resolution, parentEventId) : changed;
    }
    case 'discard-random': {
      const first = discardRandom(match, effect.target === 'opponent' ? opponent : seat, effect.amount, resolution, parentEventId);
      return effect.target === 'both' ? discardRandom(first, opponent, effect.amount, resolution, parentEventId) : first;
    }
    case 'return': {
      const candidates = getEffectTargets(match, source, effect.filter, resolution.catalog);
      if (candidates.length > 0) {
        if (effect.selection === 'random') {
          const target = candidates[randomIndex(candidates.length, resolution.random)];
          return returnToHand(match, target, resolution, parentEventId);
        }
        return { ...match, pendingTarget: { ...source, kind: 'return', effect, parentEventId } };
      }
      recordCombatEvent(resolution, { type: 'no-effect-targets', cardId: sourceId, effect: 'return', parentEventId });
      return match;
    }
    case 'destroy': return resolveDestroyEffect(match, source, effect, resolution, parentEventId);
    case 'destroy-self': {
      const { origin } = source;
      if (match.board[origin.row][origin.column]?.cardId !== sourceId) return match;
      const batch = removeEffectTargets(match, [origin], 'destroy', resolution, parentEventId, sourceId);
      return resolveOverloads(batch.match, batch.removed, resolution);
    }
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
  match: SharedMatch, source: EffectSource, effect: CombatEffect, trigger: 'cast' | PassiveTrigger,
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

export function resolveSeatPassives(
  match: SharedMatch, seat: MatchSeat, trigger: 'start-turn' | 'end-turn' | 'friendly-play',
  resolution: EffectResolution, parentEventId?: string,
): SharedMatch {
  let current = match;
  match.board.forEach((cells, row) => cells.forEach((cell, column) => {
    if (!cell || current.board[row][column]?.cardId !== cell.cardId) return;
    const instance = current.cards[cell.cardId];
    const passive = resolution.catalog.cards[instance.definitionId].passive;
    if (instance.owner !== seat || passive?.trigger !== trigger || getHealthResult(current)) return;

    current = triggerMatchEffect(
      current, { seat, sourceId: instance.id, origin: { row, column } }, passive.effect, trigger, resolution, parentEventId,
    );
  }));
  return current;
}

export function resolveDiscardPassives(
  match: SharedMatch, count: number, resolution: EffectResolution, parentEventId: string,
): SharedMatch {
  if (count === 0) return match;

  let current = match;
  match.board.forEach((cells, row) => cells.forEach((cell, column) => {
    if (!cell) return;
    const { id, owner, definitionId } = match.cards[cell.cardId];
    const passive = resolution.catalog.cards[definitionId].passive;
    if (passive?.trigger !== 'discard') return;

    current = triggerMatchEffect(current, { seat: owner, sourceId: id, origin: { row, column } },
      { ...passive.effect, amount: passive.effect.amount * count }, 'discard', resolution, parentEventId);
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
  if (pending.kind === 'return') return returnToHand({ ...match, pendingTarget: null }, position, resolution, pending.parentEventId);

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
  const side = match.sides[defender];
  const damage = Math.max(0, power);
  const absorbed = Math.min(side.shield, damage);
  const shield = side.shield - absorbed;
  if (absorbed > 0) recordCombatEvent(resolution, {
    type: 'shield-absorbed', defender, amount: absorbed, shieldLeft: shield, parentEventId: attackEventId,
  });

  const amount = Math.min(side.health, damage - absorbed);
  const health = side.health - amount;
  if (amount > 0) recordCombatEvent(resolution, {
    type: 'health-damaged', defender, amount, healthLeft: health, parentEventId: attackEventId,
  });
  return { ...match, sides: { ...match.sides, [defender]: { ...side, health, shield } } };
}
