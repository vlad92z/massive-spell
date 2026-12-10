import type { CombatCatalog, MatchSeat, SharedMatch } from '../../../types/sharedCombat';
import { SHARED_COMBAT_CATALOG } from '../../../utils/sharedCombatCatalog';

export const RUNE_FADE_MS = 300;
export const RUNE_TRAVEL_MS = 400;
export const VOID_SMOKE_MS = 520;
const VOID_PLACEMENT_DELAY_MS = 140;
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

function getAttackMotion(before: SharedMatch, events: SharedMatch['combatLog'][number]['events']) {
  const attackIndex = events.findIndex((event) => event.type === 'attack-committed');
  const attack = events[attackIndex];
  if (attack?.type !== 'attack-committed' || attack.power <= 0) return null;

  const { defender, power } = attack;
  const attacker: MatchSeat = defender === 'player' ? 'opponent' : 'player';
  let { health, shield } = before.sides[defender];
  for (const event of events.slice(0, attackIndex)) {
    if (event.type === 'health-healed' && event.seat === defender) health = event.healthLeft;
    if (event.type === 'health-damaged' && event.defender === defender) health = event.healthLeft;
    if (event.type === 'shield-granted' && 'seat' in event && event.seat === defender) shield = event.shield;
    if (event.type === 'shield-absorbed' && 'defender' in event && event.defender === defender) shield = event.shieldLeft;
  }

  let shieldDamage = 0;
  let healthAfterHit = health;
  for (const event of events.slice(attackIndex + 1)) {
    if (event.parentEventId !== attack.id) continue;
    if (event.type === 'shield-absorbed') shieldDamage += event.amount;
    if (event.type === 'health-damaged') healthAfterHit = event.healthLeft;
  }
  const shieldDuration = ATTACK_DAMAGE_MS * shieldDamage / power;
  const powerMotion: CounterMotion = { from: power, to: 0, delay: 0, duration: ATTACK_DAMAGE_MS };
  const shieldMotion: CounterMotion = { from: shield, to: shield - shieldDamage, delay: 0, duration: shieldDuration };
  const healthMotion: CounterMotion = { from: health, to: healthAfterHit, delay: shieldDuration, duration: ATTACK_DAMAGE_MS - shieldDuration };
  return {
    attacker,
    defender,
    index: attackIndex,
    power: powerMotion,
    shield: shieldMotion,
    health: healthMotion,
  };
}

export function getCombatBoardMotion(before: SharedMatch, after: SharedMatch, getHandBounds?: GetHandCardBounds) {
  const entries = after.combatLog.slice(before.combatLog.length);
  const events = entries.flatMap(({ events }) => events);
  const placed = events.find((event) => event.type === 'card-played');
  const attack = getAttackMotion(before, events);

  const isVoid = (cardId: string | undefined) => {
    const card = cardId === undefined ? undefined : after.cards[cardId];
    return !!card && cardDefinitions[card.definitionId]?.disciplineId === 'void';
  };
  const placementSmoke = isVoid(placed?.cardId);
  const handSmoke: { cardId: string; bounds: HandCardBounds }[] = [];
  let origin: HandCardBounds | undefined;
  if (placed) {
    const { cardId } = placed;
    const { owner } = before.cards[cardId];
    const index = before.sides[owner].hand.indexOf(cardId);
    if (placementSmoke) {
      const bounds = getHandBounds?.(owner, index, 'card');
      if (bounds) handSmoke.push({ cardId, bounds });
    } else {
      origin = getHandBounds?.(owner, index);
    }
  }
  const landingDelay = origin ? RUNE_TRAVEL_MS : handSmoke.length ? VOID_PLACEMENT_DELAY_MS : 0;

  // Only the player's discarded cards are visible. An opponent card puffs when its play reveals it.
  if (getHandBounds && events.some((event) => event.type === 'cards-discarded' && event.seat === 'player')) {
    before.sides.player.hand.forEach((cardId, index) => {
      if (cardId === placed?.cardId || after.sides.player.hand.includes(cardId) || !isVoid(cardId)) return;
      const bounds = getHandBounds('player', index, 'card');
      if (bounds) handSmoke.push({ cardId, bounds });
    });
  }

  const removed = events.flatMap((event, index) => {
    if (event.type !== 'card-removed') return [];
    const delay = placed ? landingDelay + (event.reason === 'consume' ? 0 : RUNE_FADE_MS)
      : attack && index > attack.index ? attack.power.duration : 0;
    return [{ ...event, delay, smoke: event.reason === 'destroy' && isVoid(event.sourceId) }];
  });
  if (!placed && !removed.length && !attack && !handSmoke.length) return null;

  const placementDuration = landingDelay + (removed.some(({ reason }) => reason !== 'consume') ? 2 : 1) * RUNE_FADE_MS;
  const duration = Math.max(
    attack ? ATTACK_DAMAGE_MS + RUNE_FADE_MS : placed ? placementDuration : RUNE_FADE_MS,
    placementSmoke ? landingDelay + VOID_SMOKE_MS : 0,
    handSmoke.length ? VOID_SMOKE_MS : 0,
    ...removed.map(({ delay, smoke }) => smoke ? delay + VOID_SMOKE_MS : 0),
  );
  return { placed, removed, origin, landingDelay, placementSmoke, handSmoke, attack, duration };
}

export type CombatBoardMotion = NonNullable<ReturnType<typeof getCombatBoardMotion>>;
