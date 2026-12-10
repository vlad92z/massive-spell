import type { MatchResult, MatchRules, MatchSeat } from './sharedCombat';

export const BALANCE_ENDPOINT = '/__balance/matches';
export const RUNE_POWER_ENDPOINT = '/__balance/rune-power';
export const BALANCE_FORMAT = 1;

export const BALANCE_RUNE_TOTALS = {
  plays: 0,
  attackPower: 0,
  shieldAbsorbed: 0,
  selfDamageAbsorbed: 0,
  friendlyDestroyed: 0,
  enemyDestroyed: 0,
  destroyed: 0,
  consumed: 0,
  shieldBroken: 0,
} as const;

export type BalanceRuneTotals = { -readonly [Key in keyof typeof BALANCE_RUNE_TOTALS]: number };
export type BalanceRune = BalanceRuneTotals & { definitionId: string; name: string; disciplineId: string };

export interface BalanceSide {
  disciplines: string[];
  deck: string[];
  maxHealth: number;
  attackHealthDamage: number;
  shieldAbsorbed?: number;
  runes: BalanceRune[];
}

export interface BalanceMatch {
  format: typeof BALANCE_FORMAT;
  id: string;
  source: 'adventure' | 'playtest';
  catalogVersion: string;
  policyVersion?: string;
  seed: number | null;
  encounter: string | null;
  rules: MatchRules;
  result: MatchResult;
  turns: number;
  completeAttackData: boolean;
  sides: Record<MatchSeat, BalanceSide>;
}

export interface RunePowerReport {
  catalogVersion: string;
  policyVersion: string;
  rulesVersion: string;
  referencePower: number;
  matchesPerRune: number;
  runes: {
    definitionId: string;
    name: string;
    disciplineId: string;
    winRateDelta: number;
  }[];
}
