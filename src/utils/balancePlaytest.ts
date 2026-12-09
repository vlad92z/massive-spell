import type { BalanceMatch, RunePowerReport } from '../types/balance';
import type { CombatCatalog, CombatCardDefinition, MatchSeat } from '../types/sharedCombat';
import { createRandomStream } from './adventureSession';
import { BALANCE_SEATS, balanceFingerprint, createBalanceMatch, summarizeBalance } from './balanceMetrics';
import { createQuickPlayMatch, QUICK_PLAY_MATCH_RULES, QUICK_PLAY_ROSTER } from './quickPlay';
import { applyMatchCommand } from './sharedCombat';
import { BALANCE_CATALOG_VERSION, SHARED_COMBAT_CATALOG, STARTER_DISCIPLINES } from './sharedCombatCatalog';
import { chooseTurnSearchCommand, TURN_SEARCH_POLICY_VERSION } from './sharedCombatTurnSearch';

interface PlaytestScenario {
  split: Record<MatchSeat, string[]>;
  seed: number;
  firstSeat: MatchSeat;
}

function* playtestScenarios(pairsPerSplit: number): Generator<PlaytestScenario> {
  const ids = STARTER_DISCIPLINES.map(({ id }) => id);
  const [anchor, ...others] = ids;
  const splits = others.flatMap((second, index) => others.slice(index + 1).map((third) => {
    const player = [anchor, second, third];
    return { player, opponent: ids.filter((id) => !player.includes(id)) };
  }));
  const seeds = createRandomStream(1);
  for (const split of splits) {
    for (let pair = 0; pair < pairsPerSplit; pair += 1) {
      const seed = Math.floor(seeds.next() * 2 ** 32);
      for (const firstSeat of BALANCE_SEATS) {
        yield { split, seed, firstSeat };
      }
    }
  }
}

function simulateMatch({ split, seed, firstSeat }: PlaytestScenario, catalog: CombatCatalog) {
  const random = createRandomStream(seed);
  let match = createQuickPlayMatch(split.player, firstSeat, random.next, catalog);
  let commands = 0;
  while (!match.result) {
    const command = chooseTurnSearchCommand(match, catalog);
    const next = applyMatchCommand(match, command, catalog, random.next);
    if (next === match || ++commands > 10_000) {
      throw new Error(`Playtest stalled for seed ${seed}, opening seat ${firstSeat}, and deck ${split.player.join(', ')}`);
    }
    match = next;
  }
  return { match, result: match.result };
}

function recordPlaytest(scenario: PlaytestScenario): BalanceMatch {
  const { split, seed } = scenario;
  const { match } = simulateMatch(scenario, SHARED_COMBAT_CATALOG);
  const id = `playtest-${BALANCE_CATALOG_VERSION}-${seed}-${balanceFingerprint([split, match.rules, TURN_SEARCH_POLICY_VERSION])}`;
  const record = createBalanceMatch(match, SHARED_COMBAT_CATALOG, {
    id, source: 'playtest', catalogVersion: BALANCE_CATALOG_VERSION, policyVersion: TURN_SEARCH_POLICY_VERSION, seed, encounter: null,
  });
  if (!record) throw new Error(`Playtest finished without a terminal log in ${id}`);
  return record;
}

export function runBalancePlaytest(pairsPerSplit = 20) {
  return Array.from(playtestScenarios(pairsPerSplit), recordPlaytest);
}

const REFERENCE_POWER = 4;

function winsOverReference(
  definition: CombatCardDefinition, scenarios: readonly PlaytestScenario[], matches: readonly BalanceMatch[],
) {
  const { id, name, disciplineId, power, shield, cast, consume, passive } = definition;
  if (power === REFERENCE_POWER && shield === 0 && !cast && !consume && !passive) return 0;

  const referenceCatalog = {
    ...SHARED_COMBAT_CATALOG,
    cards: { ...SHARED_COMBAT_CATALOG.cards, [id]: { id, name, disciplineId, power: REFERENCE_POWER, shield: 0 } },
  };
  return scenarios.reduce((change, scenario, index) => {
    // Each Discipline belongs to exactly one side. Keeping the same slot preserves the opening shuffle.
    const owner = scenario.split.player.includes(disciplineId) ? 'player' : 'opponent';
    const originalWon = matches[index].result.winner === owner;
    const referenceWon = simulateMatch(scenario, referenceCatalog).result.winner === owner;
    return change + Number(originalWon) - Number(referenceWon);
  }, 0);
}

export function runRunePowerPlaytest(pairsPerSplit = 200): { matches: BalanceMatch[]; report: RunePowerReport } {
  if (!Number.isSafeInteger(pairsPerSplit) || pairsPerSplit < 1) throw new Error('Rune power playtests need at least one pair per split');
  const scenarios = Array.from(playtestScenarios(pairsPerSplit));
  const matches = scenarios.map(recordPlaytest);
  const catalogue: CombatCatalog = SHARED_COMBAT_CATALOG;
  const runeIds = new Set(QUICK_PLAY_ROSTER.disciplines.flatMap(({ cards }) => cards.map(({ definitionId }) => definitionId)));
  const runes = Array.from(runeIds, (definitionId) => {
    const definition = catalogue.cards[definitionId];
    return {
      definitionId, name: definition.name, disciplineId: definition.disciplineId,
      winRateDelta: winsOverReference(definition, scenarios, matches) / matches.length,
    };
  }).sort((a, b) => b.winRateDelta - a.winRateDelta || a.name.localeCompare(b.name));
  return {
    matches,
    report: {
      catalogVersion: BALANCE_CATALOG_VERSION, policyVersion: TURN_SEARCH_POLICY_VERSION,
      rulesVersion: balanceFingerprint(QUICK_PLAY_MATCH_RULES), referencePower: REFERENCE_POWER,
      matchesPerRune: matches.length, runes,
    },
  };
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
