import type { BalanceMatch } from '../types/balance';
import { createRandomStream } from './adventureSession';
import { BALANCE_SEATS, balanceFingerprint, createBalanceMatch, summarizeBalance } from './balanceMetrics';
import { applyMatchCommand, createSharedMatch } from './sharedCombat';
import { BALANCE_CATALOG_VERSION, createStarterRoster, SHARED_COMBAT_CATALOG, STARTER_DISCIPLINES } from './sharedCombatCatalog';
import { chooseSharedOpponentCommand } from './sharedCombatOpponent';

export function runBalancePlaytest() {
  const pairsPerSplit = 20;
  const roster = createStarterRoster('Arcane Apprentice', 75);
  const ids = STARTER_DISCIPLINES.map(({ id }) => id);
  const [anchor, ...others] = ids;
  const splits = others.flatMap((second, index) => others.slice(index + 1).map((third) => {
    const player = [anchor, second, third];
    return { player, opponent: ids.filter((id) => !player.includes(id)) };
  }));
  const seeds = createRandomStream(1);
  const records: BalanceMatch[] = [];

  for (const split of splits) {
    for (let pair = 0; pair < pairsPerSplit; pair += 1) {
      const seed = Math.floor(seeds.next() * 2 ** 32);
      for (const skipOpeningAttack of [true, false]) {
        for (const firstSeat of BALANCE_SEATS) {
          const random = createRandomStream(seed);
          let match = createSharedMatch({
            player: { roster, draftedDisciplines: split.player },
            opponent: { roster, draftedDisciplines: split.opponent },
          }, SHARED_COMBAT_CATALOG, random.next, {
            firstSeat,
            skipOpeningAttack,
            timeoutOutcome: 'draw',
            simultaneousDefeatOutcome: 'draw',
          });
          const id = `playtest-${BALANCE_CATALOG_VERSION}-${seed}-${balanceFingerprint([split, match.rules, 1])}`;

          let commands = 0;
          while (!match.result) {
            const command = chooseSharedOpponentCommand(match, SHARED_COMBAT_CATALOG, 1, match.activeSeat);
            const next = applyMatchCommand(match, command, SHARED_COMBAT_CATALOG, random.next);
            if (next === match || ++commands > 10_000) throw new Error(`Playtest stalled in ${id}`);
            match = next;
          }

          const record = createBalanceMatch(match, SHARED_COMBAT_CATALOG, {
            id, source: 'playtest', catalogVersion: BALANCE_CATALOG_VERSION, seed, encounter: null,
          });
          if (!record) throw new Error(`Playtest finished without a terminal log in ${id}`);
          records.push(record);
        }
      }
    }
  }
  return records;
}

export function summarizeBalancePlaytest(matches: BalanceMatch[]) {
  return [true, false].map((skipOpeningAttack) => {
    const selected = matches.filter((record) => record.rules.skipOpeningAttack === skipOpeningAttack);
    const { disciplines } = summarizeBalance(selected, BALANCE_SEATS);
    return {
      openingProtection: skipOpeningAttack,
      matches: selected.length,
      firstSeatWins: selected.filter((record) => record.result.winner === record.rules.firstSeat).length,
      draws: selected.filter((record) => record.result.winner === null).length,
      disciplineWinRates: Object.fromEntries(disciplines.map((row) => [row.disciplines[0], Math.round(row.winRate * 1000) / 10])),
    };
  });
}
