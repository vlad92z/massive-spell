import type { MatchSeat, SharedMatch } from '../../../types/sharedCombat';

export const RUNE_FADE_MS = 300;
export const RUNE_TRAVEL_MS = 400;
const ATTACK_DAMAGE_MS = 800;

export interface CounterMotion {
  from: number;
  to: number;
  delay: number;
  duration: number;
}

export type HandArtworkPosition = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;
export type GetHandArtworkPosition = (seat: MatchSeat, index: number) => HandArtworkPosition | undefined;

function getAttackMotion(before: SharedMatch, events: SharedMatch['combatLog'][number]['events']) {
  const attackIndex = events.findIndex((event) => event.type === 'attack-committed');
  const attack = events[attackIndex];
  if (attack?.type !== 'attack-committed' || attack.power <= 0) return null;

  const { defender, power } = attack;
  const attacker: MatchSeat = defender === 'player' ? 'opponent' : 'player';
  const shields = new Map(before.board.flat().flatMap((cell) =>
    cell && before.cards[cell.cardId].owner === defender ? [[cell.cardId, cell.shield] as const] : [],
  ));
  let health = before.sides[defender].health;
  for (const event of events.slice(0, attackIndex)) {
    if (event.type === 'health-healed' && event.seat === defender) health = event.healthLeft;
    if (event.type === 'health-damaged' && event.defender === defender) health = event.healthLeft;
    if (event.type === 'card-removed' || event.type === 'card-returned') shields.delete(event.cardId);
    if (event.type === 'shield-granted' && shields.has(event.cardId)) shields.set(event.cardId, event.shield);
    if (event.type === 'shield-absorbed' && shields.has(event.cardId)) shields.set(event.cardId, event.shieldLeft);
  }

  const shield = [...shields.values()].reduce((total, value) => total + value, 0);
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

export function getCombatBoardMotion(before: SharedMatch, after: SharedMatch, getOrigin?: GetHandArtworkPosition) {
  const entries = after.combatLog.slice(before.combatLog.length);
  const events = entries.flatMap(({ events }) => events);
  const placed = events.find((event) => event.type === 'card-played');
  const removed = events.flatMap((event, index) => event.type === 'card-removed' ? [{ ...event, index }] : []);
  const attack = getAttackMotion(before, events);
  if (!placed && !removed.length && !attack) return null;

  const seat = placed ? before.cards[placed.cardId].owner : null;
  const origin = seat && placed ? getOrigin?.(seat, before.sides[seat].hand.indexOf(placed.cardId)) : undefined;
  const landingDelay = origin ? RUNE_TRAVEL_MS : 0;
  const placementDuration = landingDelay + (removed.some(({ reason }) => reason !== 'consume') ? 2 : 1) * RUNE_FADE_MS;
  const duration = attack ? ATTACK_DAMAGE_MS + RUNE_FADE_MS : placed ? placementDuration : RUNE_FADE_MS;
  return { placed, removed, origin, landingDelay, attack, duration };
}

export type CombatBoardMotion = NonNullable<ReturnType<typeof getCombatBoardMotion>>;
