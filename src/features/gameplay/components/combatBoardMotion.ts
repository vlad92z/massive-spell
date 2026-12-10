import type { BoardPosition, CombatCatalog, MatchSeat, SharedMatch } from '../../../types/sharedCombat';
import { SHARED_COMBAT_CATALOG } from '../../../utils/sharedCombatCatalog';

export const RUNE_FADE_MS = 300;
export const RUNE_TRAVEL_MS = 400;
export const RUNE_MIST_MS = 520;
export const FIRE_FLARE_MS = 540;
export const FROST_PULSE_MS = 600;
export const RUNE_RETURN_MS = 820;
export const LIGHTNING_REACH_MS = 120;
export const LIGHTNING_ARC_MS = 280;
const RUNE_PULSE_MS = { frost: FROST_PULSE_MS, lightning: 480, life: 520 };
const MIST_PLACEMENT_DELAY_MS = 140;
const ATTACK_DAMAGE_MS = 800;
const cardDefinitions: CombatCatalog['cards'] = SHARED_COMBAT_CATALOG.cards;

export interface CounterMotion {
  from: number;
  to: number;
  delay: number;
  duration: number;
}

export type HandCardBounds = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;
export type GetHandCardBounds = (seat: MatchSeat, index: number, part?: 'card' | 'artwork') => HandCardBounds | undefined;
export type ProjectileDiscipline = 'fire' | 'frost' | 'wind' | 'void' | 'life';
export type MistDiscipline = 'void' | 'life';
export interface RunePulse { id: string; delay: number; duration: number; tone: keyof typeof RUNE_PULSE_MS }
export interface LightningArcMotion {
  id: string;
  from: { bounds: HandCardBounds } | { position: BoardPosition };
  to: BoardPosition;
  delay: number;
}

type CombatEvents = SharedMatch['combatLog'][number]['events'];
type PlayEvent = Extract<CombatEvents[number], { type: 'card-played' }>;
type EffectDelay = (eventIndex: number) => number;

function getCardDefinition(match: SharedMatch, cardId?: string) {
  const card = cardId === undefined ? undefined : match.cards[cardId];
  return card && cardDefinitions[card.definitionId];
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
    index: attackIndex,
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
  const flares = new Map<string, { id: string; cardId: string; delay: number }>();
  events.forEach((event, index) => {
    let cardId: string;
    if (event.type === 'power-changed' && event.amount > 0 && getCardDefinition(after, event.cardId)?.disciplineId === 'fire') {
      cardId = event.cardId;
    } else if (event.type === 'self-damage-committed' && event.amount > 0 && event.parentEventId) {
      const source = eventsById.get(event.parentEventId);
      if (source?.type !== 'effect-triggered' || source.trigger !== 'end-turn' || after.cards[source.cardId]?.definitionId !== 'burn') return;
      cardId = source.cardId;
    } else {
      return;
    }

    const delay = effectDelay(index);
    // A Scorch buff and Burn's self-damage can light the same rune during one end turn.
    const key = `${cardId}:${delay}`;
    if (!flares.has(key)) flares.set(key, { id: event.id, cardId, delay });
  });
  return Array.from(flares.values()).flatMap((flare) => {
    const position = positions.get(flare.cardId);
    return position ? [{ ...flare, position }] : [];
  });
}

function getRunePulses(match: SharedMatch, events: CombatEvents, placed: PlayEvent | undefined, effectDelay: EffectDelay) {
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
    else return;
    const delay = effectDelay(index) + (placed?.cardId === trigger.cardId ? RUNE_FADE_MS / 2 : 0);
    const key = `${trigger.cardId}:${delay}`;
    if (!pulses.has(key)) pulses.set(key, {
      id: trigger.id, cardId: trigger.cardId, delay, tone, duration: RUNE_PULSE_MS[tone],
    });
  });
  return [...pulses.values()];
}

function getRuneReturns(before: SharedMatch, after: SharedMatch, events: CombatEvents, placed: PlayEvent | undefined, effectDelay: EffectDelay) {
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
    const delay = effectDelay(index) + (placed ? RUNE_FADE_MS : 0);
    const shield = updatedShield.get(event.cardId) ?? (previous?.cardId === event.cardId
      ? previous.shield : getCardDefinition(after, event.cardId)?.shield ?? 0);
    return [{ ...event, power, shield, delay }];
  });
}

export function getCombatBoardMotion(before: SharedMatch, after: SharedMatch, getHandBounds?: GetHandCardBounds) {
  const entries = after.combatLog.slice(before.combatLog.length);
  const events = entries.flatMap(({ events }) => events);
  const placed = events.find((event) => event.type === 'card-played');
  const attack = getAttackMotion(before, events);
  const eventsById = new Map(events.map((event) => [event.id, event]));
  const positions = getRunePositions(before, after, placed);

  const discipline = getCardDefinition(after, placed?.cardId)?.disciplineId;
  const placementMist: MistDiscipline | undefined = discipline === 'void' || discipline === 'life' ? discipline : undefined;
  const placementLightning = discipline === 'lightning';
  const projectile: ProjectileDiscipline | undefined = discipline === 'fire' || discipline === 'frost' || discipline === 'wind' || discipline === 'void' || discipline === 'life' ? discipline : undefined;
  const handMist: { cardId: string; bounds: HandCardBounds; discipline: MistDiscipline }[] = [];
  let origin: HandCardBounds | undefined;
  if (placed) {
    const { cardId } = placed;
    const { owner } = before.cards[cardId];
    const index = before.sides[owner].hand.indexOf(cardId);
    if (placementMist) {
      const bounds = getHandBounds?.(owner, index, 'card');
      if (bounds) handMist.push({ cardId, bounds, discipline: placementMist });
    }
    origin = getHandBounds?.(owner, index);
  }
  const lightningArcs: LightningArcMotion[] = [];
  if (placed && placementLightning && origin) {
    lightningArcs.push({ id: placed.id, from: { bounds: origin }, to: placed.position, delay: 0 });
  }
  const landingDelay = origin ? (placementLightning ? LIGHTNING_REACH_MS : RUNE_TRAVEL_MS) : handMist.length ? MIST_PLACEMENT_DELAY_MS : 0;
  const effectDelay: EffectDelay = (index) => attack && index > attack.index ? attack.power.duration : landingDelay;

  // Only the player's discarded cards are visible. An opponent card puffs when its play reveals it.
  if (getHandBounds && events.some((event) => event.type === 'cards-discarded' && event.seat === 'player')) {
    before.sides.player.hand.forEach((cardId, index) => {
      if (cardId === placed?.cardId || after.sides.player.hand.includes(cardId) || getCardDefinition(after, cardId)?.disciplineId !== 'void') return;
      const bounds = getHandBounds('player', index, 'card');
      if (bounds) handMist.push({ cardId, bounds, discipline: 'void' });
    });
  }

  const lightningArrivals = new Map<string, number>();
  const targetProjectiles: { id: string; from: BoardPosition; to: BoardPosition; delay: number; discipline: 'void' | 'life' }[] = [];
  const removed = events.flatMap((event, index) => {
    if (event.type !== 'card-removed') return [];
    let delay = effectDelay(index) + (placed && event.reason !== 'consume' ? RUNE_FADE_MS : 0);
    const sourceDiscipline = getCardDefinition(after, event.sourceId)?.disciplineId;
    const smoke = event.reason === 'destroy' && sourceDiscipline === 'void';
    if (event.reason === 'destroy' && (sourceDiscipline === 'void' || sourceDiscipline === 'life') && event.sourceId) {
      const trigger = event.parentEventId ? eventsById.get(event.parentEventId) : undefined;
      const source = trigger?.type === 'effect-triggered' ? trigger.position
        : before.pendingTarget?.sourceId === event.sourceId ? before.pendingTarget.origin : positions.get(event.sourceId);
      if (source && (source.row !== event.position.row || source.column !== event.position.column)) {
        const incoming = trigger?.parentEventId ? lightningArrivals.get(trigger.parentEventId) : undefined;
        const projectileDelay = Math.max(delay, incoming ?? 0);
        targetProjectiles.push({ id: event.id, from: source, to: event.position, delay: projectileDelay, discipline: sourceDiscipline });
        delay = projectileDelay + RUNE_TRAVEL_MS;
        lightningArrivals.set(event.id, delay);
      }
    }
    if (event.reason === 'destroy' && sourceDiscipline === 'lightning' && event.sourceId) {
      const trigger = event.parentEventId ? eventsById.get(event.parentEventId) : undefined;
      const source = trigger?.type === 'effect-triggered' ? trigger.position
        : before.pendingTarget?.sourceId === event.sourceId ? before.pendingTarget.origin : positions.get(event.sourceId);
      if (source) {
        const incoming = trigger?.parentEventId ? lightningArrivals.get(trigger.parentEventId) : undefined;
        const arcDelay = Math.max(delay, incoming ?? 0);
        lightningArcs.push({ id: event.id, from: { position: source }, to: event.position, delay: arcDelay });
        delay = arcDelay + LIGHTNING_REACH_MS;
        lightningArrivals.set(event.id, delay);
      }
    }
    return [{ ...event, shield: event.shield ?? 0, delay, smoke }];
  });
  const fireFlares = getFireFlares(after, events, effectDelay, eventsById, positions);
  const runePulses = getRunePulses(after, events, placed, effectDelay);
  const returns = getRuneReturns(before, after, events, placed, effectDelay);
  if (!placed && !removed.length && !attack && !handMist.length && !fireFlares.length && !runePulses.length && !returns.length) return null;

  const duration = Math.max(
    attack ? ATTACK_DAMAGE_MS + RUNE_FADE_MS : landingDelay + RUNE_FADE_MS,
    placementMist ? landingDelay + RUNE_MIST_MS : 0,
    handMist.length ? RUNE_MIST_MS : 0,
    ...removed.map(({ delay, smoke }) => delay + (smoke ? RUNE_MIST_MS : RUNE_FADE_MS)),
    ...fireFlares.map(({ delay }) => delay + FIRE_FLARE_MS),
    ...runePulses.map(({ delay, duration }) => delay + duration),
    ...returns.map(({ delay }) => delay + RUNE_RETURN_MS),
    ...lightningArcs.map(({ delay }) => delay + LIGHTNING_ARC_MS),
  );
  return { placed, removed, origin, landingDelay, placementMist, placementLightning, handMist, projectile, fireFlares, runePulses, returns, lightningArcs, targetProjectiles, attack, duration };
}

export type CombatBoardMotion = NonNullable<ReturnType<typeof getCombatBoardMotion>>;
