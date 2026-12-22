import type { DisciplineDraft } from './disciplineDraft';
import { STANDARD_DRAFT_RULES } from './disciplineDraft';
import type { QuickPlaySession } from './quickPlay';
import { STARTER_DISCIPLINES } from './sharedCombatCatalog';
import { isInteger, isRecord, isSavedDraft, isSavedMatch, migrateMatchShield } from './sharedCombatPersistence';

const storageKey = 'massive-spell-quick-play';
const version = 3;

function isQuickPlayDraft(value: unknown): value is DisciplineDraft {
  if (!isSavedDraft(value)) return false;
  const { picked, rules } = value;
  const quota = STANDARD_DRAFT_RULES.quotas.player;
  const schedule = STANDARD_DRAFT_RULES.schedule;
  const picks = [...picked.player, ...picked.opponent];
  const awaitingOpponent = picked.player.length === picked.opponent.length + 1;
  const nextSeat = awaitingOpponent ? 'opponent' : picked.player.length === quota ? null : 'player';
  return (awaitingOpponent || picked.player.length === picked.opponent.length) && picked.player.length <= quota
    && new Set(picks).size === picks.length
    && value.activeSeat === nextSeat
    && rules.schedule.length === schedule.length
    && rules.schedule.every(({ seat, count }, index) => seat === schedule[index].seat && count === schedule[index].count)
    && (['player', 'opponent'] as const).every((seat) => value.forced[seat].length === 0
      && value.blocked[seat].length === 0 && value.pools[seat].length === STARTER_DISCIPLINES.length
      && STARTER_DISCIPLINES.every(({ id }, index) => value.pools[seat][index] === id));
}

function isQuickPlaySession(value: unknown): value is QuickPlaySession {
  return isRecord(value) && isInteger(value.seed) && value.seed < 2 ** 32
    && isInteger(value.randomState) && value.randomState < 2 ** 32
    && (value.match === null ? isQuickPlayDraft(value.draft) : value.draft === null && isSavedMatch(value.match));
}

export function loadQuickPlayState(): QuickPlaySession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw === null) return null;
    const payload: unknown = JSON.parse(raw);
    if (!isRecord(payload) || typeof payload.version !== 'number' || ![1, 2, version].includes(payload.version)) return null;
    const state = payload.version === 1 ? migrateMatchShield(payload.state, true) : payload.state;
    return isQuickPlaySession(state) ? state : null;
  } catch {
    return null;
  }
}

export function saveQuickPlayState(state: QuickPlaySession): void {
  if (typeof window === 'undefined') return;
  try {
    if (state.match?.result) window.localStorage.removeItem(storageKey);
    else window.localStorage.setItem(storageKey, JSON.stringify({ version, state }));
  } catch (error) {
    console.error('Failed to save Quick Play', error);
  }
}
