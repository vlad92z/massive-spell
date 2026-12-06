import type { DraftOverrides } from './disciplineDraft';
import { STARTER_DISCIPLINES } from './sharedCombatCatalog';

export function disciplineName(id: string): string {
  return STARTER_DISCIPLINES.find((discipline) => discipline.id === id)?.name ?? id;
}

export function describeDraftRestrictions(overrides: DraftOverrides = {}): string[] {
  const descriptions: string[] = [];
  const { forced, blocked } = overrides;
  if (forced?.player?.length) descriptions.push(`You start with ${forced.player.map(disciplineName).join(', ')}.`);
  if (forced?.opponent?.length) descriptions.push(`Opponent starts with ${forced.opponent.map(disciplineName).join(', ')}.`);
  if (blocked?.player?.length) descriptions.push(`You cannot pick ${blocked.player.map(disciplineName).join(', ')}.`);
  if (blocked?.opponent?.length) descriptions.push(`Opponent cannot pick ${blocked.opponent.map(disciplineName).join(', ')}.`);
  return descriptions;
}
