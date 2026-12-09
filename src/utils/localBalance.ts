import { BALANCE_ENDPOINT, RUNE_POWER_ENDPOINT } from '../types/balance';
import type { BalanceMatch, RunePowerReport } from '../types/balance';
import type { SharedMatch } from '../types/sharedCombat';
import { balanceFingerprint, createBalanceMatch } from './balanceMetrics';
import { BALANCE_CATALOG_VERSION, SHARED_COMBAT_CATALOG } from './sharedCombatCatalog';

const outboxPrefix = 'massive-spell:balance:';

export function localBalanceAvailable() {
  return import.meta.env.DEV && typeof window !== 'undefined'
    && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
}

async function saveBalanceMatch(body: string) {
  const response = await fetch(BALANCE_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  });
  if (!response.ok) throw new Error(`Balance record returned HTTP ${response.status}`);
}

export function recordAdventureBalance(match: SharedMatch, encounterId: string, monsterId: string, randomState: number) {
  const start = match.balanceStart;
  const catalogVersion = !start ? 'legacy'
    : start.catalogVersion === BALANCE_CATALOG_VERSION ? BALANCE_CATALOG_VERSION
      : `${start.catalogVersion}-to-${BALANCE_CATALOG_VERSION}`;
  const record = createBalanceMatch(match, SHARED_COMBAT_CATALOG, {
    id: `adventure-${start?.seed ?? 'legacy'}-${randomState}-${balanceFingerprint([encounterId, match.combatLog])}`,
    source: 'adventure',
    catalogVersion,
    seed: start?.seed ?? null,
    encounter: monsterId,
  });
  if (!record) return;

  const body = JSON.stringify(record);
  const key = outboxPrefix + record.id;
  try {
    localStorage.setItem(key, body);
  } catch {
    // Still send the record when browser storage is full or unavailable.
  }
  void saveBalanceMatch(body).then(() => localStorage.removeItem(key)).catch((error: unknown) => {
    console.warn('Balance record will be retried on the next local visit', error);
  });
}

export async function flushBalanceRecords() {
  try {
    const keys = Object.keys(localStorage).filter((key) => key.startsWith(outboxPrefix));
    for (const key of keys) {
      const body = localStorage.getItem(key);
      if (body === null) continue;
      await saveBalanceMatch(body);
      localStorage.removeItem(key);
    }
  } catch {
    // Leave unsent records queued for the next visit.
  }
}

export async function loadBalanceMatches(signal: AbortSignal): Promise<BalanceMatch[]> {
  await flushBalanceRecords();
  const response = await fetch(BALANCE_ENDPOINT, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`Balance records returned HTTP ${response.status}`);
  return response.json();
}

export async function loadRunePowerReports(signal: AbortSignal): Promise<RunePowerReport[]> {
  const response = await fetch(RUNE_POWER_ENDPOINT, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`Rune power reports returned HTTP ${response.status}`);
  return response.json();
}
