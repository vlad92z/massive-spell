import type { BoardPosition, CombatCatalog, MatchSeat, SharedMatch } from '../../../types/sharedCombat';
import { SHARED_COMBAT_CATALOG } from '../../../utils/sharedCombatCatalog';
import { getCastPlayback, getTurnPlayback } from './combatTurnPlayback';
import { getHandCardRotation } from './Player/handCardLayout';

export const RUNE_FADE_MS = 300;
export const RUNE_TRAVEL_MS = 400;
export const RUNE_MIST_MS = 520;
export const FIRE_FLARE_MS = 540;
export const FROST_PULSE_MS = 600;
export const RUNE_RETURN_MS = 560;
export const PILE_TRANSFER_MS = 380;
export const LIGHTNING_REACH_MS = 120;
export const LIGHTNING_ARC_MS = 280;
export const LIFE_REACH_MS = 180;
export const LIFE_ARC_MS = 360;
export const END_TURN_FLASH_MS = 160;
export const END_TURN_EFFECT_PAUSE_MS = 100;
const RUNE_PULSE_MS = { frost: FROST_PULSE_MS, lightning: 480, life: 520, owner: END_TURN_FLASH_MS };
const MIST_PLACEMENT_DELAY_MS = 140;
const ATTACK_DAMAGE_MS = 800;
const CARD_DEAL_STAGGER_MS = 65;
const seats = ['player', 'opponent'] as const;
const cardDefinitions: CombatCatalog['cards'] = SHARED_COMBAT_CATALOG.cards;

export interface CounterMotion {
  from: number;
  to: number;
  delay: number;
  duration: number;
}

export type HandCardBounds = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;
export type GetHandCardBounds = (seat: MatchSeat, index: number, part?: 'card' | 'artwork') => HandCardBounds | undefined;
export type ProjectileDiscipline = 'fire' | 'frost' | 'wind' | 'void';
export type MistDiscipline = 'void' | 'life';
export interface RunePulse { id: string; delay: number; duration: number; tone: keyof typeof RUNE_PULSE_MS }
export interface RuneArcMotion {
  id: string;
  from: { bounds: HandCardBounds } | { position: BoardPosition };
  to: BoardPosition | { seat: MatchSeat };
  delay: number;
}

interface TargetProjectileMotion {
  id: string;
  from: BoardPosition;
  to: BoardPosition;
  delay: number;
  discipline: ProjectileDiscipline;
}

type CombatEvents = SharedMatch['combatLog'][number]['events'];
type PlayEvent = Extract<CombatEvents[number], { type: 'card-played' }>;
type EffectDelay = (eventIndex: number) => number;

interface PileTransfer {
  id: string;
  seat: MatchSeat;
  cardId?: string;
  from: { zone: 'draw' } | { zone: 'hand'; bounds: HandCardBounds; rotation: number };
  to: 'hand' | 'discard';
  delay: number;
}

function getPileTransfers(
  before: SharedMatch | null, after: SharedMatch, events: CombatEvents, effectDelay: EffectDelay, getHandBounds?: GetHandCardBounds,
): PileTransfer[] {
  if (!before) return seats.flatMap((seat) => after.sides[seat].hand.map((cardId, index) => ({
    id: cardId, seat, cardId, from: { zone: 'draw' }, to: 'hand', delay: index * CARD_DEAL_STAGGER_MS,
  })));

  // Draw and discard log entries carry counts. Resolve their visual destinations from the card zones.
  const boardTransfers = new Set(events.flatMap((event) =>
    event.type === 'card-played' || event.type === 'card-returned' ? [event.cardId] : []));
  const transfers: PileTransfer[] = [];
  for (const seat of seats) {
    const { hand } = before.sides[seat];
    const drawn = after.sides[seat].hand.filter((id) => !hand.includes(id) && !boardTransfers.has(id));
    const discarded = after.sides[seat].discardPile.filter((id) => hand.includes(id) && !boardTransfers.has(id));
    events.forEach((event, index) => {
      if (event.type === 'cards-drawn' && event.seat === seat) {
        const delay = effectDelay(index);
        drawn.splice(0, event.amount - event.overflow).forEach((cardId, offset) => transfers.push({
          id: cardId, seat, cardId, from: { zone: 'draw' }, to: 'hand', delay: delay + offset * CARD_DEAL_STAGGER_MS,
        }));
        for (let overflow = 0; overflow < event.overflow; overflow++) {
          transfers.push({ id: `${event.id}:${overflow}`, seat, from: { zone: 'draw' }, to: 'discard',
            delay: delay + (event.amount - event.overflow + overflow) * CARD_DEAL_STAGGER_MS });
        }
      }
      if (event.type === 'cards-discarded' && event.seat === seat) {
        discarded.splice(0, event.amount).forEach((cardId, offset) => {
          const handIndex = hand.indexOf(cardId);
          const bounds = getHandBounds?.(seat, handIndex, 'card');
          if (bounds) transfers.push({ id: cardId, seat, cardId, to: 'discard',
            from: { zone: 'hand', bounds, rotation: getHandCardRotation(hand.length, handIndex) },
            delay: effectDelay(index) + offset * CARD_DEAL_STAGGER_MS });
        });
      }
    });
  }
  return transfers;
}

function getCardDefinition(match: SharedMatch, cardId?: string) {
  const card = cardId === undefined ? undefined : match.cards[cardId];
  return card && cardDefinitions[card.definitionId];
}

function isProjectileDiscipline(discipline: string | undefined): discipline is ProjectileDiscipline {
  return discipline === 'fire' || discipline === 'frost' || discipline === 'wind' || discipline === 'void';
}

function getAttackMotion(before: SharedMatch, events: CombatEvents) {
  const attackIndex = events.findIndex((event) => event.type === 'attack-committed');
  const attack = events[attackIndex];
  if (attack?.type !== 'attack-committed' || attack.power <= 0) return null;

  const { defender, power } = attack;
  const attacker: MatchSeat = defender === 'player' ? 'opponent' : 'player';
  let { health } = before.sides[defender];
  for (const event of events.slice(0, attackIndex)) {
    if (event.type === 'health-healed' && event.seat === defender) health = event.healthLeft;
    if (event.type === 'health-damaged' && event.defender === defender) health = event.healthLeft;
  }

  let blockedDamage = 0;
  let healthAfterHit = health;
  for (const event of events.slice(attackIndex + 1)) {
    if (event.parentEventId !== attack.id) continue;
    if (event.type === 'shield-blocked') blockedDamage += event.amount;
    if (event.type === 'health-damaged') healthAfterHit = event.healthLeft;
  }
  const shieldDuration = ATTACK_DAMAGE_MS * blockedDamage / power;
  const powerMotion: CounterMotion = { from: power, to: 0, delay: 0, duration: ATTACK_DAMAGE_MS };
  const healthMotion: CounterMotion = { from: health, to: healthAfterHit, delay: shieldDuration, duration: ATTACK_DAMAGE_MS - shieldDuration };
  return {
    attacker,
    defender,
    power: powerMotion,
    health: healthMotion,
  };
}

function getRunePositions(before: SharedMatch, after: SharedMatch, placed: PlayEvent | undefined) {
  const positions = new Map<string, BoardPosition>();
  for (const board of [before.board, after.board]) {
    board.forEach((cells, row) => cells.forEach((cell, column) => {
      if (cell) positions.set(cell.cardId, { row, column });
    }));
  }
  if (placed) positions.set(placed.cardId, placed.position);
  return positions;
}

function getFireFlares(
  after: SharedMatch, events: CombatEvents, effectDelay: EffectDelay,
  eventsById: ReadonlyMap<string, CombatEvents[number]>, positions: ReadonlyMap<string, BoardPosition>,
) {
  const flares = new Map<string, { id: string; cardId: string; delay: number; duration: number }>();
  events.forEach((event, index) => {
    const source = event.parentEventId ? eventsById.get(event.parentEventId) : undefined;
    let cardId: string;
    if (event.type === 'power-changed' && event.amount > 0 && (getCardDefinition(after, event.cardId)?.disciplineId === 'fire'
      || (source?.type === 'effect-triggered' && getCardDefinition(after, source.cardId)?.disciplineId === 'fire'))) {
      cardId = event.cardId;
    } else if (event.type === 'self-damage-committed' && event.amount > 0) {
      if (source?.type !== 'effect-triggered' || source.trigger !== 'end-turn' || after.cards[source.cardId]?.definitionId !== 'burn') return;
      cardId = source.cardId;
    } else {
      return;
    }

    const delay = effectDelay(index);
    const duration = source?.type === 'effect-triggered' && source.trigger === 'end-turn' ? END_TURN_FLASH_MS : FIRE_FLARE_MS;
    // A Scorch buff and Burn's self-damage can light the same rune during one end turn.
    const key = `${cardId}:${delay}`;
    if (!flares.has(key)) flares.set(key, { id: event.id, cardId, delay, duration });
  });
  return Array.from(flares.values()).flatMap((flare) => {
    const position = positions.get(flare.cardId);
    return position ? [{ ...flare, position }] : [];
  });
}

function getRunePulses(
  match: SharedMatch, events: CombatEvents, placed: PlayEvent | undefined, effectDelay: EffectDelay,
  contributorImpacts: ReadonlyMap<string, number>,
) {
  const pulses = new Map<string, RunePulse & { cardId: string }>();
  events.forEach((event, index) => {
    const trigger = event.type === 'effect-triggered' || (event.type === 'card-played'
      && getCardDefinition(match, event.cardId)?.shield) ? event : undefined;
    if (!trigger) return;
    const definition = getCardDefinition(match, trigger.cardId);
    let tone: RunePulse['tone'];
    if (definition?.disciplineId === 'frost') tone = 'frost';
    else if (trigger.type === 'effect-triggered' && definition?.disciplineId === 'life') tone = 'life';
    else if (trigger.type === 'effect-triggered' && definition?.id === 'charge' && trigger.trigger === 'end-turn') tone = 'lightning';
    else if (trigger.type === 'effect-triggered' && trigger.trigger === 'end-turn') tone = 'owner';
    else return;
    const delay = Math.max(
      effectDelay(index) + (placed?.cardId === trigger.cardId ? RUNE_FADE_MS / 2 : 0), contributorImpacts.get(event.id) ?? 0,
    );
    const key = `${trigger.cardId}:${delay}`;
    const duration = trigger.type === 'effect-triggered' && trigger.trigger === 'end-turn' ? END_TURN_FLASH_MS : RUNE_PULSE_MS[tone];
    if (!pulses.has(key)) pulses.set(key, {
      id: trigger.id, cardId: trigger.cardId, delay, tone, duration,
    });
  });
  return [...pulses.values()];
}

function getRuneReturns(before: SharedMatch, after: SharedMatch, events: CombatEvents, effectDelay: EffectDelay) {
  const updatedPower = new Map<string, number>();
  const updatedShield = new Map<string, number>();
  return events.flatMap((event, index) => {
    if (event.type === 'power-changed') updatedPower.set(event.cardId, event.power);
    if (event.type === 'shield-granted' && 'cardId' in event) updatedShield.set(event.cardId, event.shield);
    if (event.type !== 'card-returned') return [];
    const { row, column } = event.position;
    const previous = before.board[row]?.[column];
    const power = updatedPower.get(event.cardId) ?? (previous?.cardId === event.cardId
      ? previous.power : getCardDefinition(after, event.cardId)?.power ?? 0);
    const delay = effectDelay(index);
    const shield = updatedShield.get(event.cardId) ?? (previous?.cardId === event.cardId
      ? previous.shield : getCardDefinition(after, event.cardId)?.shield ?? 0);
    return [{ ...event, power, shield, delay }];
  });
}

export function getCombatBoardMotion(previous: SharedMatch | null, after: SharedMatch, getHandBounds?: GetHandCardBounds) {
  const before = previous ?? after;
  const entries = after.combatLog.slice(before.combatLog.length);
  const events = entries.flatMap(({ events }) => events);
  const endTurn = entries[0]?.action === 'end-turn' ? entries[0] : undefined;
  const placed = events.find((event) => event.type === 'card-played');
  const attack = getAttackMotion(before, events);
  const eventsById = new Map(events.map((event) => [event.id, event]));
  const positions = getRunePositions(before, after, placed);

  const discipline = getCardDefinition(after, placed?.cardId)?.disciplineId;
  const placementMist: MistDiscipline | undefined = discipline === 'void' || discipline === 'life' ? discipline : undefined;
  const placementArc = discipline === 'lightning' || discipline === 'life' ? discipline : undefined;
  const projectile = isProjectileDiscipline(discipline) ? discipline : undefined;
  const handMist: { cardId: string; bounds: HandCardBounds; discipline: MistDiscipline; delay: number }[] = [];
  let origin: HandCardBounds | undefined;
  if (placed) {
    const { cardId } = placed;
    const { owner } = before.cards[cardId];
    const index = before.sides[owner].hand.indexOf(cardId);
    if (placementMist) {
      const bounds = getHandBounds?.(owner, index, 'card');
      if (bounds) handMist.push({ cardId, bounds, discipline: placementMist, delay: 0 });
    }
    origin = getHandBounds?.(owner, index);
  }
  const lightningArcs: RuneArcMotion[] = [];
  const lifeArcs: RuneArcMotion[] = [];
  if (placed && origin && placementArc) {
    (placementArc === 'life' ? lifeArcs : lightningArcs).push({
      id: placed.id, from: { bounds: origin }, to: placed.position, delay: 0,
    });
  }
  const placementTravel = placementArc === 'life' ? LIFE_REACH_MS : placementArc === 'lightning' ? LIGHTNING_REACH_MS : RUNE_TRAVEL_MS;
  const landingDelay = origin ? placementTravel : handMist.length ? MIST_PLACEMENT_DELAY_MS : 0;
  const eventDelays = new Map<string, number>();
  const contributorImpacts = new Map<string, number>();
  const effectDelay: EffectDelay = (index) => eventDelays.get(events[index].id) ?? landingDelay;
  let effectStart = 0;
  let nextEffectStart = 0;
  const turnHandoff = () => Math.max(nextEffectStart, attack ? attack.power.delay + ATTACK_DAMAGE_MS : 0);
  const targetProjectiles: TargetProjectileMotion[] = [];
  function launch(
    id: string, from: BoardPosition, to: BoardPosition, delay: number, discipline: string | undefined, allowSameSquare = false,
  ) {
    const sameSquare = from.row === to.row && from.column === to.column;
    if (sameSquare && !allowSameSquare) return delay;
    if (discipline === 'lightning' || discipline === 'life') {
      (discipline === 'life' ? lifeArcs : lightningArcs).push({ id, from: { position: from }, to, delay });
      return delay + (discipline === 'life' ? LIFE_REACH_MS : LIGHTNING_REACH_MS);
    }
    if (!sameSquare && isProjectileDiscipline(discipline)) {
      targetProjectiles.push({ id, from, to, delay, discipline });
      return delay + RUNE_TRAVEL_MS;
    }
    return delay;
  }
  const removed = events.flatMap((event, index) => {
    const duringEndTurn = endTurn && index < endTurn.events.length;
    if (duringEndTurn && event.type === 'effect-triggered' && event.trigger === 'end-turn') {
      effectStart = nextEffectStart;
      nextEffectStart += END_TURN_FLASH_MS + END_TURN_EFFECT_PAUSE_MS;
    }
    if (duringEndTurn && (event.type === 'attack-committed' || event.type === 'attack-skipped')) {
      effectStart = nextEffectStart;
      if (attack) attack.power.delay = effectStart;
    }
    const parent = event.parentEventId;
    const cause = parent ? eventsById.get(parent) : undefined;
    const parentDelay = parent ? contributorImpacts.get(parent) ?? eventDelays.get(parent) ?? 0 : 0;
    let delay = Math.max(duringEndTurn ? effectStart : endTurn ? turnHandoff() : landingDelay, parentDelay);
    const trigger = cause?.type === 'effect-triggered' ? cause : undefined;
    const sourceId = trigger?.cardId ?? (event.type === 'card-removed' ? event.sourceId
      : event.type === 'card-returned' ? before.pendingTarget?.sourceId : undefined);
    const source = trigger?.position ?? (sourceId && (before.pendingTarget?.sourceId === sourceId
      ? before.pendingTarget.origin : positions.get(sourceId)));
    const sourceDiscipline = getCardDefinition(after, sourceId)?.disciplineId;

    if (event.type === 'effect-triggered') {
      const causedByPlay = event.trigger === 'shielded-play' && cause?.type === 'card-played';
      const contributors = event.contributors ?? (causedByPlay ? [cause.position] : []);
      const discipline = getCardDefinition(after, event.cardId)?.disciplineId;
      let impact = delay;
      contributors.forEach((from, index) => {
        impact = Math.max(impact, launch(`${event.id}:contributor:${index}`, from, event.position, delay, discipline));
      });
      contributorImpacts.set(event.id, impact);
      if (duringEndTurn && impact > delay) nextEffectStart = Math.max(nextEffectStart, impact + END_TURN_EFFECT_PAUSE_MS);
    }

    if (event.type === 'card-removed' && event.reason === 'destroy' && source) {
      const startsAt = Math.max(delay, placed ? landingDelay + RUNE_FADE_MS : 0);
      delay = launch(event.id, source, event.position, startsAt, sourceDiscipline, sourceId !== event.cardId);
    }
    if (event.type === 'power-changed' || (event.type === 'shield-granted' && 'cardId' in event)) {
      const target = event.type === 'power-changed' ? positions.get(event.cardId) : event.position;
      if (source && target) delay = launch(event.id, source, target, delay, sourceDiscipline);
    }
    if (event.type === 'health-healed' && event.amount > 0 && source && sourceDiscipline === 'life') {
      lifeArcs.push({ id: event.id, from: { position: source }, to: { seat: event.seat }, delay });
      delay += LIFE_REACH_MS;
    }
    if (event.type === 'card-returned') {
      delay = Math.max(delay, placed ? landingDelay + RUNE_FADE_MS : 0);
      if (source) delay = launch(event.id, source, event.position, delay, 'wind');
    }

    eventDelays.set(event.id, delay);
    if (duringEndTurn && (delay > effectStart || event.type === 'card-returned')) {
      const finish = event.type === 'card-returned' ? delay + RUNE_RETURN_MS : delay;
      nextEffectStart = Math.max(nextEffectStart, finish + END_TURN_EFFECT_PAUSE_MS);
    }
    if (event.type !== 'card-removed') return [];
    const smoke = event.reason === 'destroy' && sourceDiscipline === 'void';
    return [{ ...event, shield: event.shield ?? 0, delay, smoke }];
  });

  const pileTransfers = getPileTransfers(previous, after, events, effectDelay, getHandBounds);
  const fireFlares = getFireFlares(after, events, effectDelay, eventsById, positions);
  const runePulses = getRunePulses(after, events, placed, effectDelay, contributorImpacts);
  const returns = getRuneReturns(before, after, events, effectDelay);
  const handoffDelay = turnHandoff();
  const turnPlayback = endTurn && handoffDelay > 0
    ? getTurnPlayback(before, endTurn.events, eventDelays, handoffDelay, positions) : null;
  if (!placed && !removed.length && !attack && !pileTransfers.length && !fireFlares.length && !runePulses.length && !returns.length
    && !targetProjectiles.length && !lifeArcs.length && !lightningArcs.length && !turnPlayback) return null;

  const duration = Math.max(
    turnPlayback ? handoffDelay : landingDelay + RUNE_FADE_MS,
    placementMist ? landingDelay + RUNE_MIST_MS : 0,
    ...handMist.map(({ delay }) => delay + RUNE_MIST_MS),
    ...removed.map(({ delay, smoke }) => delay + (smoke ? RUNE_MIST_MS : RUNE_FADE_MS)),
    ...fireFlares.map(({ delay, duration }) => delay + duration),
    ...runePulses.map(({ delay, duration }) => delay + duration),
    ...returns.map(({ delay }) => delay + RUNE_RETURN_MS),
    ...pileTransfers.map(({ delay }) => delay + PILE_TRANSFER_MS),
    ...targetProjectiles.map(({ delay, discipline }) => delay + RUNE_TRAVEL_MS + (discipline === 'wind' ? RUNE_FADE_MS : 110)),
    ...lightningArcs.map(({ delay }) => delay + LIGHTNING_ARC_MS),
    ...lifeArcs.map(({ delay }) => delay + LIFE_ARC_MS),
  );
  const castPlayback = placed ? getCastPlayback(after, events, eventDelays, landingDelay, positions, duration) : null;
  return { placed, removed, origin, landingDelay, placementMist, placementArc, handMist, projectile, fireFlares, runePulses, returns, pileTransfers,
    lightningArcs, lifeArcs, targetProjectiles, attack, duration, turnPlayback, castPlayback, eventDelays };
}

export type CombatBoardMotion = NonNullable<ReturnType<typeof getCombatBoardMotion>>;
