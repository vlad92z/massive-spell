import { describe, expect, it } from 'vitest';
import { createRandomStream } from './adventureSession';
import { runBalancePlaytest, runRunePowerPlaytest } from './balancePlaytest';
import { createQuickPlayMatch } from './quickPlay';
import { applyMatchCommand } from './sharedCombat';
import { SHARED_COMBAT_CATALOG } from './sharedCombatCatalog';
import { chooseTurnSearchCommand } from './sharedCombatTurnSearch';

describe('rune power playtest', () => {
  it('scores the change in the rune owner’s win rate over the same match starts', () => {
    const { matches, report } = runRunePowerPlaytest(1);
    expect(report.matchesPerRune).toBe(20);
    expect(matches).toEqual(runBalancePlaytest(1));
    expect(report.runes.find(({ definitionId }) => definitionId === 'cinder')?.winRateDelta).toBe(0);

    const breeze = SHARED_COMBAT_CATALOG.cards['wind-shatter'];
    const reference = {
      ...SHARED_COMBAT_CATALOG,
      cards: { ...SHARED_COMBAT_CATALOG.cards, [breeze.id]: { ...breeze, cast: undefined, power: report.referencePower } },
    };
    let originalWins = 0;
    let referenceWins = 0;
    for (const original of matches) {
      const owner = original.sides.player.deck.includes(breeze.id) ? 'player' : 'opponent';
      const random = createRandomStream(original.seed!);
      const playerDisciplines = SHARED_COMBAT_CATALOG.disciplines.map(({ id }) => id)
        .filter((id) => original.sides.player.disciplines.includes(id));
      let match = createQuickPlayMatch(playerDisciplines, original.rules.firstSeat, random.next, reference);
      while (!match.result) {
        const command = chooseTurnSearchCommand(match, reference);
        const next = applyMatchCommand(match, command, reference, random.next);
        expect(next).not.toBe(match);
        match = next;
      }
      if (original.result.winner === owner) originalWins += 1;
      if (match.result.winner === owner) referenceWins += 1;
    }
    expect(report.runes.find(({ definitionId }) => definitionId === breeze.id)?.winRateDelta)
      .toBe((originalWins - referenceWins) / matches.length);
  });
});
