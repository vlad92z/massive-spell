import type { BoardPosition, CombatCatalog, MatchSeat, SharedMatch } from '../../../types/sharedCombat';
import { SHARED_COMBAT_CATALOG } from '../../../utils/sharedCombatCatalog';
import { getTurnPlayback } from './combatTurnPlayback';

export const RUNE_FADE_MS = 300;
export const RUNE_TRAVEL_MS = 400;
export const RUNE_MIST_MS = 520;
export const FIRE_FLARE_MS = 540;
export const FROST_PULSE_MS = 600;
export const RUNE_RETURN_MS = 820;
export const LIGHTNING_REACH_MS = 120;
export const LIGHTNING_ARC_MS = 280;
export const END_TURN_FLASH_MS = 160;
export const END_TURN_EFFECT_PAUSE_MS = 100;
const RUNE_PULSE_MS = { frost: FROST_PULSE_MS, lightning: 480, life: 520, owner: END_TURN_FLASH_MS };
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
    if (event.type === 'power-changed' && event.amount > 0 && getCardDefinition(after, event.cardId)?.disciplineId === 'fire') {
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
    else if (trigger.type === 'effect-triggered' && trigger.trigger === 'end-turn') tone = 'owner';
    else return;
    const delay = effectDelay(index) + (placed?.cardId === trigger.cardId ? RUNE_FADE_MS / 2 : 0);
    const key = `${trigger.cardId}:${delay}`;
    const duration = trigger.type === 'effect-triggered' && trigger.trigger === 'end-turn' ? END_TURN_FLASH_MS : RUNE_PULSE_MS[tone];
    if (!pulses.has(key)) pulses.set(key, {
      id: trigger.id, cardId: trigger.cardId, delay, tone, duration,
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
  const endTurn = entries[0]?.action === 'end-turn' ? entries[0] : undefined;
  const placed = events.find((event) => event.type === 'card-played');
  const attack = getAttackMotion(before, events);
  const eventsById = new Map(events.map((event) => [event.id, event]));
  const positions = getRunePositions(before, after, placed);

  const discipline = getCardDefinition(after, placed?.cardId)?.disciplineId;
  const placementMist: MistDiscipline | undefined = discipline === 'void' || discipline === 'life' ? discipline : undefined;
  const placementLightning = discipline === 'lightning';
  const projectile: ProjectileDiscipline | undefined = discipline === 'fire' || discipline === 'frost' || discipline === 'wind' || discipline === 'void' || discipline === 'life' ? discipline : undefined;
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
  const lightningArcs: LightningArcMotion[] = [];
  if (placed && placementLightning && origin) {
    lightningArcs.push({ id: placed.id, from: { bounds: origin }, to: placed.position, delay: 0 });
  }
  const landingDelay = origin ? (placementLightning ? LIGHTNING_REACH_MS : RUNE_TRAVEL_MS) : handMist.length ? MIST_PLACEMENT_DELAY_MS : 0;
  const eventDelays = new Map<string, number>();
  const effectDelay: EffectDelay = (index) => eventDelays.get(events[index].id) ?? landingDelay;
  let effectStart = 0;
  let nextEffectStart = 0;
  const turnHandoff = () => Math.max(nextEffectStart, attack ? attack.power.delay + ATTACK_DAMAGE_MS : 0);
  const targetProjectiles: { id: string; from: BoardPosition; to: BoardPosition; delay: number; discipline: 'void' | 'life' }[] = [];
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
    const parentDelay = event.parentEventId ? eventDelays.get(event.parentEventId) ?? 0 : 0;
    let delay = duringEndTurn ? Math.max(effectStart, parentDelay) : endTurn ? turnHandoff() : landingDelay;
    if (duringEndTurn && event.type === 'card-returned') {
      nextEffectStart = Math.max(nextEffectStart, delay + RUNE_RETURN_MS + END_TURN_EFFECT_PAUSE_MS);
    }
    eventDelays.set(event.id, delay);
    if (event.type !== 'card-removed') return [];
    delay += placed && event.reason !== 'consume' ? RUNE_FADE_MS : 0;
    const sourceDiscipline = getCardDefinition(after, event.sourceId)?.disciplineId;
    const smoke = event.reason === 'destroy' && sourceDiscipline === 'void';
    if (event.reason === 'destroy' && event.sourceId) {
      const trigger = event.parentEventId ? eventsById.get(event.parentEventId) : undefined;
      const source = trigger?.type === 'effect-triggered' ? trigger.position
        : before.pendingTarget?.sourceId === event.sourceId ? before.pendingTarget.origin : positions.get(event.sourceId);
      if (source) {
        const causeDelay = trigger?.parentEventId ? eventDelays.get(trigger.parentEventId) ?? 0 : 0;
        if (sourceDiscipline === 'lightning') {
          const arcDelay = Math.max(delay, causeDelay);
          lightningArcs.push({ id: event.id, from: { position: source }, to: event.position, delay: arcDelay });
          delay = arcDelay + LIGHTNING_REACH_MS;
        } else if ((sourceDiscipline === 'void' || sourceDiscipline === 'life')
          && (source.row !== event.position.row || source.column !== event.position.column)) {
          const projectileDelay = Math.max(delay, causeDelay);
          targetProjectiles.push({ id: event.id, from: source, to: event.position, delay: projectileDelay, discipline: sourceDiscipline });
          delay = projectileDelay + RUNE_TRAVEL_MS;
        }
      }
    }
    eventDelays.set(event.id, delay);
    if (duringEndTurn) {
      nextEffectStart = Math.max(nextEffectStart, delay + END_TURN_EFFECT_PAUSE_MS);
    }
    return [{ ...event, shield: event.shield ?? 0, delay, smoke }];
  });

  // Only the player's discarded cards are visible. An opponent card puffs when its play reveals it.
  const discard = events.find((event) => event.type === 'cards-discarded' && event.seat === 'player');
  if (getHandBounds && discard) {
    before.sides.player.hand.forEach((cardId, index) => {
      if (cardId === placed?.cardId || after.sides.player.hand.includes(cardId) || getCardDefinition(after, cardId)?.disciplineId !== 'void') return;
      const bounds = getHandBounds('player', index, 'card');
      if (bounds) handMist.push({ cardId, bounds, discipline: 'void', delay: endTurn ? eventDelays.get(discard.id) ?? 0 : 0 });
    });
  }
  const fireFlares = getFireFlares(after, events, effectDelay, eventsById, positions);
  const runePulses = getRunePulses(after, events, placed, effectDelay);
  const returns = getRuneReturns(before, after, events, placed, effectDelay);
  const handoffDelay = turnHandoff();
  const turnPlayback = endTurn && handoffDelay > 0
    ? getTurnPlayback(before, endTurn.events, eventDelays, handoffDelay, positions) : null;
  if (!placed && !removed.length && !attack && !handMist.length && !fireFlares.length && !runePulses.length && !returns.length && !turnPlayback) return null;

  const duration = Math.max(
    turnPlayback ? handoffDelay : landingDelay + RUNE_FADE_MS,
    placementMist ? landingDelay + RUNE_MIST_MS : 0,
    ...handMist.map(({ delay }) => delay + RUNE_MIST_MS),
    ...removed.map(({ delay, smoke }) => delay + (smoke ? RUNE_MIST_MS : RUNE_FADE_MS)),
    ...fireFlares.map(({ delay, duration }) => delay + duration),
    ...runePulses.map(({ delay, duration }) => delay + duration),
    ...returns.map(({ delay }) => delay + RUNE_RETURN_MS),
    ...lightningArcs.map(({ delay }) => delay + LIGHTNING_ARC_MS),
  );
  return { placed, removed, origin, landingDelay, placementMist, placementLightning, handMist, projectile, fireFlares, runePulses, returns, lightningArcs, targetProjectiles, attack, duration, turnPlayback, eventDelays };
}

export type CombatBoardMotion = NonNullable<ReturnType<typeof getCombatBoardMotion>>;
