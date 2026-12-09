import type { BalanceMatch } from '../types/balance';
import { createRandomStream } from './adventureSession';
import { BALANCE_SEATS, balanceFingerprint, createBalanceMatch, summarizeBalance } from './balanceMetrics';
import { createQuickPlayMatch } from './quickPlay';
import { applyMatchCommand } from './sharedCombat';
import { BALANCE_CATALOG_VERSION, SHARED_COMBAT_CATALOG, STARTER_DISCIPLINES } from './sharedCombatCatalog';
import { chooseTurnSearchCommand, TURN_SEARCH_POLICY_VERSION } from './sharedCombatTurnSearch';

export function runBalancePlaytest(pairsPerSplit = 20) {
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
      for (const firstSeat of BALANCE_SEATS) {
        const random = createRandomStream(seed);
        let match = createQuickPlayMatch(split.player, firstSeat, random.next);
        const id = `playtest-${BALANCE_CATALOG_VERSION}-${seed}-${balanceFingerprint([split, match.rules, TURN_SEARCH_POLICY_VERSION])}`;

        let commands = 0;
        while (!match.result) {
          const command = chooseTurnSearchCommand(match, SHARED_COMBAT_CATALOG);
          const next = applyMatchCommand(match, command, SHARED_COMBAT_CATALOG, random.next);
          if (next === match || ++commands > 10_000) throw new Error(`Playtest stalled in ${id}`);
          match = next;
        }

        const record = createBalanceMatch(match, SHARED_COMBAT_CATALOG, {
          id, source: 'playtest', catalogVersion: BALANCE_CATALOG_VERSION, policyVersion: TURN_SEARCH_POLICY_VERSION, seed, encounter: null,
        });
        if (!record) throw new Error(`Playtest finished without a terminal log in ${id}`);
        records.push(record);
      }
    }
  }
  return records;
}

export function summarizeBalancePlaytest(matches: BalanceMatch[]) {
  const { disciplines } = summarizeBalance(matches, BALANCE_SEATS);
  return {
    matches: matches.length,
    firstSeatWins: matches.filter((record) => record.result.winner === record.rules.firstSeat).length,
    draws: matches.filter((record) => record.result.winner === null).length,
    disciplineWinRates: Object.fromEntries(disciplines.map((row) => [row.disciplines[0], Math.round(row.winRate * 1000) / 10])),
  };
}
