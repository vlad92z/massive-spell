import type { CombatCatalog, MatchCommand, SharedMatch } from '../types/sharedCombat';
import { applyMatchCommand } from './sharedCombat';

export function playOpponentTurn(match: SharedMatch, catalog: CombatCatalog, random: () => number,
  chooseOpponentCommand: (match: SharedMatch) => MatchCommand): SharedMatch {
  let current = match;
  while (!current.result && current.activeSeat === 'opponent') {
    const next = applyMatchCommand(current, chooseOpponentCommand(current), catalog, random);
    if (next === current) throw new Error('Opponent selected an illegal match command');
    current = next;
  }
  return current;
}

