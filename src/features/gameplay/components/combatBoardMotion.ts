import type { CombatLogEntry } from '../../../types/sharedCombat';

export const RUNE_FADE_MS = 300;

export function getCombatBoardMotion(entries: readonly CombatLogEntry[]) {
  const events = entries.flatMap(({ events }) => events);
  const placed = events.find((event) => event.type === 'card-played');
  const removed = events.filter((event) => event.type === 'card-removed');
  if (!placed && !removed.length) return null;

  const duration = placed && removed.some(({ reason }) => reason !== 'consume') ? 2 * RUNE_FADE_MS : RUNE_FADE_MS;
  return { placed, removed, duration };
}

export type CombatBoardMotion = NonNullable<ReturnType<typeof getCombatBoardMotion>>;
