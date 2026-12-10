import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BALANCE_FORMAT, BALANCE_RUNE_TOTALS } from '../src/types/balance';
import type { BalanceMatch, BalanceSide, RunePowerReport } from '../src/types/balance';

const directory = 'logs/balance';
export const balanceLogPath = join(directory, 'matches.jsonl');
const runePowerDirectory = join(directory, 'rune-power');

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInteger(value: unknown, min = 0): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min;
}

function isStringList(value: unknown, length: number) {
  return Array.isArray(value) && value.length === length && value.every((item: unknown) => typeof item === 'string');
}

function isBalanceSide(value: unknown): value is BalanceSide {
  return isObject(value) && isStringList(value.disciplines, 3) && isStringList(value.deck, 15)
    && isInteger(value.maxHealth, 1) && isInteger(value.attackHealthDamage)
    && (value.shieldAbsorbed === undefined || isInteger(value.shieldAbsorbed)) && Array.isArray(value.runes)
    && value.runes.length <= 15 && value.runes.every((rune: unknown) => isObject(rune)
      && typeof rune.definitionId === 'string' && typeof rune.name === 'string' && typeof rune.disciplineId === 'string'
      && Object.keys(BALANCE_RUNE_TOTALS).every((key) => isInteger(rune[key], key === 'attackPower' ? Number.MIN_SAFE_INTEGER : 0)));
}

export function isBalanceMatch(value: unknown): value is BalanceMatch {
  if (!isObject(value) || value.format !== BALANCE_FORMAT || typeof value.id !== 'string'
    || !/^[a-z0-9-]{1,120}$/.test(value.id)
    || (value.source !== 'adventure' && value.source !== 'playtest') || typeof value.catalogVersion !== 'string'
    || (value.policyVersion !== undefined && typeof value.policyVersion !== 'string')
    || (value.seed !== null && (!isInteger(value.seed) || value.seed >= 2 ** 32))
    || (value.encounter !== null && typeof value.encounter !== 'string')
    || !isInteger(value.turns, 1) || typeof value.completeAttackData !== 'boolean'
    || !isObject(value.rules) || !isObject(value.result) || !isObject(value.sides)) return false;

  const { rules, result, sides } = value;
  return (rules.firstSeat === 'player' || rules.firstSeat === 'opponent') && typeof rules.skipOpeningAttack === 'boolean'
    && (rules.firstTurnFocus === undefined || isInteger(rules.firstTurnFocus))
    && isInteger(rules.rows, 1) && isInteger(rules.columns, 1) && isInteger(rules.handLimit, 1)
    && isInteger(rules.openingHandSize) && isInteger(rules.roundLimit, 1)
    && (rules.timeoutOutcome === 'draw' || rules.timeoutOutcome === 'defeat')
    && (rules.simultaneousDefeatOutcome === 'draw' || rules.simultaneousDefeatOutcome === 'defeat')
    && (result.reason === 'health' || result.reason === 'timeout')
    && (result.winner === null || result.winner === 'opponent' || (result.winner === 'player' && result.reason === 'health'))
    && isBalanceSide(sides.player) && isBalanceSide(sides.opponent);
}

async function readBalanceFile(root: string) {
  return readFile(join(root, balanceLogPath), 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
}

function readMatches(contents: string) {
  const records = new Map<string, BalanceMatch>();
  for (const line of contents.split('\n')) {
    if (!line.trim()) continue;
    try {
      const record: unknown = JSON.parse(line);
      if (isBalanceMatch(record)) records.set(record.id, record);
    } catch {
      // A partially written line doesn't prevent reading other matches.
    }
  }
  return records;
}

export async function loadBalanceFile(root: string) {
  return [...readMatches(await readBalanceFile(root)).values()];
}

export async function loadRunePowerReports(root: string): Promise<RunePowerReport[]> {
  const path = join(root, runePowerDirectory);
  const files = await readdir(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  return Promise.all(files.filter((file) => file.endsWith('.json')).map(async (file) =>
    JSON.parse(await readFile(join(path, file), 'utf8')) as RunePowerReport));
}

export async function saveRunePowerReport(root: string, report: RunePowerReport) {
  const path = join(root, runePowerDirectory);
  await mkdir(path, { recursive: true });
  const filename = `${report.catalogVersion}-${report.policyVersion}-${report.rulesVersion}.json`;
  const temporaryPath = join(path, `${randomUUID()}.tmp`);
  try {
    await writeFile(temporaryPath, JSON.stringify(report) + '\n');
    await rename(temporaryPath, join(path, filename));
  } finally {
    await rm(temporaryPath, { force: true });
  }
}

let pendingWrite: Promise<unknown> = Promise.resolve();

export function appendBalanceMatches(root: string, matches: readonly BalanceMatch[]) {
  const write = pendingWrite.then(async () => {
    const contents = await readBalanceFile(root);
    const seen = readMatches(contents);
    const newLines: string[] = [];
    for (const match of matches) {
      if (seen.has(match.id)) continue;
      seen.set(match.id, match);
      newLines.push(JSON.stringify(match));
    }
    if (newLines.length) {
      await mkdir(join(root, directory), { recursive: true });
      const separator = contents.length > 0 && !contents.endsWith('\n') ? '\n' : '';
      await appendFile(join(root, balanceLogPath), separator + newLines.join('\n') + '\n', 'utf8');
    }
    return newLines.length;
  });
  pendingWrite = write.catch(() => {});
  return write;
}
