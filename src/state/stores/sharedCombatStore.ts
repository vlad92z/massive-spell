import { createStore } from 'zustand';
import type { CombatCatalog, MatchCommand, SharedMatch } from '../../types/sharedCombat';
import { playOpponentTurn } from '../../utils/playOpponentTurn';
import { applyMatchCommand } from '../../utils/sharedCombat';

export function createSharedCombatStore(
  initialMatch: SharedMatch,
  catalog: CombatCatalog,
  random: () => number,
  chooseOpponentCommand: (match: SharedMatch) => MatchCommand,
) {
  return createStore<{ match: SharedMatch; dispatch: (command: MatchCommand) => void }>()((set) => ({
    match: playOpponentTurn(initialMatch, catalog, random, chooseOpponentCommand),
    dispatch: (command) => set((state) => {
      const match = applyMatchCommand(state.match, command, catalog, random);
      return match === state.match ? state : { match: playOpponentTurn(match, catalog, random, chooseOpponentCommand) };
    }),
  }));
}
