import { BALANCE_FORMAT, BALANCE_RUNE_TOTALS } from '../types/balance';
import type { BalanceMatch, BalanceRune } from '../types/balance';
import type { CombatCatalog, MatchSeat, SharedMatch } from '../types/sharedCombat';

export const BALANCE_SEATS = ['player', 'opponent'] as const;

export function balanceFingerprint(value: unknown): string {
  const data = JSON.stringify(value);
  let hash = 2166136261;
  for (let index = 0; index < data.length; index += 1) {
    hash = Math.imul(hash ^ data.charCodeAt(index), 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function createBalanceMatch(
  match: SharedMatch,
  catalog: CombatCatalog,
  identity: Pick<BalanceMatch, 'id' | 'source' | 'catalogVersion' | 'policyVersion' | 'seed' | 'encounter'>,
): BalanceMatch | null {
  const end = match.combatLog.at(-1);
  if (!match.result || !end?.events.some(({ type }) => type === 'match-ended')) return null;

  const deck: Record<MatchSeat, string[]> = { player: [], opponent: [] };
  const runes = { player: new Map<string, BalanceRune>(), opponent: new Map<string, BalanceRune>() };
  const attackHealthDamage = { player: 0, opponent: 0 };
  const shieldAbsorbed = { player: 0, opponent: 0 };
  const damageSources = new Map<string, 'attack' | 'self-damage'>();
  for (const { owner, definitionId } of Object.values(match.cards)) {
    deck[owner].push(definitionId);
    const { name, disciplineId } = catalog.cards[definitionId];
    runes[owner].set(definitionId, { definitionId, name, disciplineId, ...BALANCE_RUNE_TOTALS });
  }
  const runeFor = (id: string) => {
    const { owner, definitionId } = match.cards[id];
    return runes[owner].get(definitionId)!;
  };

  let completeAttackData = true;
  for (const entry of match.combatLog) {
    for (const event of entry.events) {
      const damageSource = event.parentEventId && damageSources.get(event.parentEventId);
      switch (event.type) {
        case 'card-played':
          runeFor(event.cardId).plays += 1;
          break;
        case 'attack-committed':
          damageSources.set(event.id, 'attack');
          if (!event.contributors) completeAttackData = false;
          for (const { cardId, power } of event.contributors ?? []) runeFor(cardId).attackPower += power;
          break;
        case 'self-damage-committed':
          damageSources.set(event.id, 'self-damage');
          break;
        case 'shield-blocked':
          shieldAbsorbed[event.defender] += event.amount;
          break;
        case 'shield-absorbed':
          if ('defender' in event) {
            shieldAbsorbed[event.defender] += event.amount;
          } else {
            shieldAbsorbed[match.cards[event.cardId].owner] += event.amount;
            runeFor(event.cardId).shieldAbsorbed += event.amount;
            if (damageSource === 'self-damage') runeFor(event.cardId).selfDamageAbsorbed += event.amount;
          }
          break;
        case 'health-damaged':
          if (damageSource === 'attack') attackHealthDamage[entry.seat] += event.amount;
          break;
        case 'card-removed': {
          const target = runeFor(event.cardId);
          if (event.reason === 'consume') target.consumed += 1;
          if (event.reason === 'shield-break') target.shieldBroken += 1;
          if (event.reason === 'destroy') {
            target.destroyed += 1;
            if (event.sourceId) {
              const source = runeFor(event.sourceId);
              const key = match.cards[event.sourceId].owner === event.owner ? 'friendlyDestroyed' : 'enemyDestroyed';
              source[key] += 1;
            }
          }
          break;
        }
      }
    }
  }

  const sideFor = (seat: MatchSeat) => ({
    disciplines: [...match.sides[seat].draftedDisciplines].sort(),
    deck: deck[seat].sort(),
    maxHealth: match.sides[seat].maxHealth,
    attackHealthDamage: attackHealthDamage[seat],
    shieldAbsorbed: shieldAbsorbed[seat],
    runes: [...runes[seat].values()].filter(({ plays }) => plays > 0),
  });
  return {
    format: BALANCE_FORMAT,
    ...identity,
    rules: match.rules,
    result: match.result,
    turns: end.turn,
    completeAttackData,
    sides: { player: sideFor('player'), opponent: sideFor('opponent') },
  };
}

interface BalanceResults {
  disciplines: string[];
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  attackHealthDamage: number;
  shieldAbsorbed: number;
  winningTurns: number[];
}

export function summarizeBalance(matches: readonly BalanceMatch[], seats: readonly MatchSeat[]) {
  const combinations = new Map<string, BalanceResults>();
  const disciplines = new Map<string, BalanceResults>();
  const runes = new Map<string, BalanceRune & { attackSamples: number }>();

  for (const match of matches) {
    for (const seat of seats) {
      const side = match.sides[seat];
      const absorbed = side.shieldAbsorbed ?? side.runes.reduce((sum, rune) => sum + rune.shieldAbsorbed, 0);
      const won = match.result.winner === seat;
      const addResult = (group: Map<string, BalanceResults>, ids: string[]) => {
        const key = ids.join('+');
        const row = group.get(key) ?? { disciplines: ids, matches: 0, wins: 0, losses: 0, draws: 0, attackHealthDamage: 0, shieldAbsorbed: 0, winningTurns: [] };
        row.matches += 1;
        row.attackHealthDamage += side.attackHealthDamage;
        row.shieldAbsorbed += absorbed;
        if (won) {
          row.wins += 1;
          row.winningTurns.push(match.turns);
        } else if (match.result.winner === null) {
          row.draws += 1;
        } else {
          row.losses += 1;
        }
        group.set(key, row);
      };
      addResult(combinations, side.disciplines);
      for (const discipline of side.disciplines) addResult(disciplines, [discipline]);

      for (const rune of side.runes) {
        const { definitionId, name, disciplineId } = rune;
        const totals = runes.get(definitionId) ?? { definitionId, name, disciplineId, ...BALANCE_RUNE_TOTALS, attackSamples: 0 };
        for (const key of Object.keys(BALANCE_RUNE_TOTALS) as (keyof typeof BALANCE_RUNE_TOTALS)[]) {
          if (key !== 'attackPower' || match.completeAttackData) totals[key] += rune[key];
        }
        if (match.completeAttackData) totals.attackSamples += rune.plays;
        runes.set(definitionId, totals);
      }
    }
  }

  const resultsFor = (group: Map<string, BalanceResults>) => [...group.values()].map((row) => {
    const turns = row.winningTurns.sort((a, b) => a - b);
    const middle = Math.floor(turns.length / 2);
    return {
      ...row,
      winRate: row.wins / row.matches,
      averageTurns: turns.length ? turns.reduce((total, count) => total + count, 0) / turns.length : null,
      medianTurns: turns.length ? (turns[middle] + turns[Math.floor((turns.length - 1) / 2)]) / 2 : null,
    };
  }).sort((a, b) => b.winRate - a.winRate || a.disciplines.join().localeCompare(b.disciplines.join()));

  return {
    combinations: resultsFor(combinations),
    disciplines: resultsFor(disciplines),
    runes: [...runes.values()].sort((a, b) => a.disciplineId.localeCompare(b.disciplineId) || a.name.localeCompare(b.name)),
  };
}
