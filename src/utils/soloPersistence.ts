import type { AdventureSession } from './adventureSession';
import type { CharacterRoster, CombatCatalog, SharedMatch } from '../types/sharedCombat';
import { getRewardReplacements } from './adventureSession';
import { MONSTER_CATALOG } from './monsterCatalog';
import { BASE_FOCUS } from './sharedCombat';
import { SHARED_COMBAT_CATALOG as catalog } from './sharedCombatCatalog';

const SOLO_STATE_KEY = 'necromancer-solo-state';
const SOLO_BEST_KEY = 'massive-spell-adventure-best';
export const SOLO_STATE_VERSION = 44;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isInteger(value: unknown, min = 0): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min;
}

function isIdList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((id) => typeof id === 'string');
}

const seats = ['player', 'opponent'] as const;
const disciplines = new Set(catalog.disciplines.map(({ id }) => id));
const locations = ['start', 'A', 'B', 'C', 'D'];
const cardDefinitions: CombatCatalog['cards'] = catalog.cards;
const isSeat = (value: unknown) => value === 'player' || value === 'opponent';
const hasCard = (id: unknown): id is string => typeof id === 'string' && Object.hasOwn(catalog.cards, id);

function isRoster(value: unknown): value is CharacterRoster {
  if (!isRecord(value) || typeof value.name !== 'string' || !isInteger(value.maxHealth, 1)
    || !Array.isArray(value.disciplines) || value.disciplines.length !== 6) return false;
  const groupIds = new Set<string>();
  const cardIds = new Set<string>();
  for (const group of value.disciplines) {
    if (!isRecord(group) || typeof group.disciplineId !== 'string' || !disciplines.has(group.disciplineId)
      || groupIds.has(group.disciplineId) || !Array.isArray(group.cards) || group.cards.length !== 5) return false;
    groupIds.add(group.disciplineId);
    for (const card of group.cards) {
      if (!isRecord(card) || typeof card.id !== 'string' || cardIds.has(card.id)
        || !hasCard(card.definitionId) || cardDefinitions[card.definitionId].disciplineId !== group.disciplineId) return false;
      cardIds.add(card.id);
    }
  }
  return true;
}

function isMap(map: unknown) {
  if (!isRecord(map) || map.regionId !== 'greenwood' || !isRecord(map.tiles) || !isRecord(map.playerPosition)
    || !isIdList(map.availableEventTokenIds)) return false;
  const { tileKey, locationId } = map.playerPosition;
  if (typeof tileKey !== 'string' || !Object.hasOwn(map.tiles, tileKey) || !locations.includes(String(locationId))) return false;
  if (!Object.entries(map.tiles).every(([key, tile]) => isRecord(tile) && tile.key === key
    && isInteger(tile.x, Number.MIN_SAFE_INTEGER) && isInteger(tile.y, Number.MIN_SAFE_INTEGER)
    && (tile.kind === 'start' || tile.kind === 'forest') && isRecord(tile.events)
    && Object.entries(tile.events).every(([location, event]) => isRecord(event) && event.locationId === location
      && locations.slice(1).includes(location) && typeof event.id === 'string' && typeof event.cleared === 'boolean'
      && (event.tokenId === null || typeof event.tokenId === 'string')
      && (event.kind === 'empty' || ((event.kind === 'combat' || event.kind === 'boss')
        && typeof event.monsterId === 'string' && Object.hasOwn(MONSTER_CATALOG, event.monsterId)))))) return false;

  const encounter = map.activeEncounter;
  if (encounter === null) return true;
  if (!isRecord(encounter) || encounter.tileKey !== tileKey || encounter.locationId !== locationId) return false;
  const tile = map.tiles[tileKey];
  if (!isRecord(tile) || !isRecord(tile.events)) return false;
  const event = tile.events[String(locationId)];
  return isRecord(event) && !event.cleared && event.id === encounter.id && event.monsterId === encounter.monsterId
    && typeof encounter.monsterId === 'string' && Object.hasOwn(MONSTER_CATALOG, encounter.monsterId);
}

function isDraft(draft: unknown) {
  if (!isRecord(draft) || (draft.activeSeat !== null && draft.activeSeat !== 'player') || !isRecord(draft.rules)) return false;
  const { schedule, quotas } = draft.rules;
  if (!Array.isArray(schedule) || !isRecord(quotas) || !schedule.every((step) => isRecord(step)
    && (step.seat === 'player' || step.seat === 'opponent') && isInteger(step.count, 1))) return false;
  for (const field of [draft.pools, draft.forced, draft.blocked, draft.picked]) {
    if (!isRecord(field) || !seats.every((seat) => {
      const ids = field[seat];
      return isIdList(ids) && ids.every((id) => disciplines.has(id));
    })) return false;
  }
  return seats.every((seat) => isInteger(quotas[seat], 1)
    && schedule.filter((step) => step.seat === seat).reduce((count, step) => count + step.count, 0) === quotas[seat]);
}

function isLogEvent(event: unknown, cards: Record<string, unknown>, rows: number, columns: number): boolean {
  if (!isRecord(event) || typeof event.id !== 'string' || typeof event.type !== 'string') return false;
  const card = (id: unknown) => typeof id === 'string' && Object.hasOwn(cards, id);
  const { position } = event;
  const onBoard = isRecord(position) && isInteger(position.row) && position.row < rows
    && isInteger(position.column) && position.column < columns;
  switch (event.type) {
    case 'card-played':
    case 'shield-absorbed':
    case 'shield-granted':
      return card(event.cardId) && onBoard;
    case 'card-removed':
      return card(event.cardId) && onBoard && (event.sourceId === undefined || card(event.sourceId));
    case 'effect-triggered':
      return card(event.cardId) && onBoard && ['cast', 'start-turn', 'end-turn', 'overload', 'discard'].includes(String(event.trigger));
    case 'card-returned':
      return card(event.cardId) && onBoard && isSeat(event.owner);
    case 'power-changed':
      return card(event.cardId) && isInteger(event.amount, Number.MIN_SAFE_INTEGER);
    case 'focus-changed':
      return isSeat(event.seat) && isInteger(event.amount, Number.MIN_SAFE_INTEGER) && isInteger(event.focus);
    case 'no-destroy-targets':
    case 'no-effect-targets':
      return card(event.cardId);
    case 'cards-drawn':
    case 'cards-discarded':
    case 'self-damage-committed':
    case 'health-healed':
      return isSeat(event.seat);
    case 'health-damaged':
      return isSeat(event.defender);
    case 'attack-committed':
      return isSeat(event.defender) && (event.contributors === undefined || (Array.isArray(event.contributors)
        && event.contributors.every((entry) => isRecord(entry) && card(entry.cardId)
          && isInteger(entry.power, Number.MIN_SAFE_INTEGER))));
    case 'attack-skipped':
      return true;
    case 'match-ended':
      return isRecord(event.result) && (event.result.winner === null || isSeat(event.result.winner));
    default:
      return false;
  }
}

function isMatch(match: unknown, finished: boolean): match is SharedMatch {
  if (!isRecord(match) || !isRecord(match.rules) || !isRecord(match.cards) || !isRecord(match.sides)
    || !isInteger(match.completedTurns)) return false;
  const start = match.balanceStart;
  if (start !== undefined && (!isRecord(start) || !isInteger(start.seed) || start.seed >= 2 ** 32
    || typeof start.catalogVersion !== 'string')) return false;
  if (finished) {
    if (!isRecord(match.result) || match.result.reason !== 'health' || match.result.winner !== 'player'
      || (match.activeSeat !== 'player' && match.activeSeat !== 'opponent') || match.pendingTarget !== null) return false;
  } else if (!isSeat(match.activeSeat) || match.result !== null) return false;
  const { rules, cards, sides } = match;
  if (![rules.rows, rules.columns, rules.roundLimit, rules.handLimit].every((value) => isInteger(value, 1))
    || !isInteger(rules.openingHandSize) || typeof rules.skipOpeningAttack !== 'boolean'
    || (rules.firstSeat !== 'player' && rules.firstSeat !== 'opponent')
    || !['draw', 'defeat'].includes(String(rules.timeoutOutcome))
    || !['draw', 'defeat'].includes(String(rules.simultaneousDefeatOutcome))) return false;

  if (!Object.entries(cards).every(([id, card]) => isRecord(card) && card.id === id && hasCard(card.definitionId)
    && (card.owner === 'player' || card.owner === 'opponent'))) return false;
  const seen = new Set<string>();
  function assign(id: unknown, seat?: string) {
    if (typeof id !== 'string' || !Object.hasOwn(cards, id) || seen.has(id)) return false;
    const card = cards[id];
    if (!isRecord(card) || (seat !== undefined && card.owner !== seat)) return false;
    seen.add(id);
    return true;
  }
  for (const seat of seats) {
    const side = sides[seat];
    if (!isRecord(side) || typeof side.name !== 'string' || !isInteger(side.health, finished && seat === 'opponent' ? 0 : 1)
      || !isInteger(side.maxHealth, side.health) || !isInteger(side.focus) || !isIdList(side.draftedDisciplines)
      || side.draftedDisciplines.length !== 3 || !side.draftedDisciplines.every((id) => disciplines.has(id))
      || ![side.hand, side.drawPile, side.discardPile].every((zone) => isIdList(zone) && zone.every((id) => assign(id, seat)))) return false;
  }
  if (!Array.isArray(match.board) || match.board.length !== rules.rows || !match.board.every((row) =>
    Array.isArray(row) && row.length === rules.columns && row.every((cell) => cell === null
      || (isRecord(cell) && isInteger(cell.power, Number.MIN_SAFE_INTEGER) && isInteger(cell.shield) && assign(cell.cardId))))
    || seen.size !== Object.keys(cards).length) return false;

  const eventIds = new Set<string>();
  const { rows, columns } = rules;
  if (!isInteger(rows, 1) || !isInteger(columns, 1)) return false;
  if (!Array.isArray(match.combatLog) || !match.combatLog.every((entry) => isRecord(entry)
    && (entry.seat === 'player' || entry.seat === 'opponent') && isInteger(entry.turn, 1)
    && ['place-card', 'draw-card', 'select-target', 'end-turn', 'start-turn'].includes(String(entry.action))
    && Array.isArray(entry.events) && entry.events.every((event) => {
      if (!isRecord(event) || typeof event.id !== 'string' || eventIds.has(event.id)
        || !isLogEvent(event, cards, rows, columns)) return false;
      eventIds.add(event.id);
      return true;
    }))) return false;

  const pending = match.pendingTarget;
  if (pending === null) return true;
  if (!isRecord(pending) || pending.seat !== match.activeSeat || !isRecord(pending.effect) || !isRecord(pending.origin)
    || !isInteger(pending.origin.row) || pending.origin.row >= match.board.length
    || !isInteger(pending.origin.column) || pending.origin.column >= match.board[pending.origin.row].length
    || typeof pending.sourceId !== 'string' || !Object.hasOwn(cards, pending.sourceId)
    || typeof pending.parentEventId !== 'string' || !eventIds.has(pending.parentEventId)
    || (pending.effect.filter !== undefined && !isRecord(pending.effect.filter))) return false;
  return (pending.kind === 'return' && pending.effect.type === 'return'
      && (pending.effect.selection === undefined || pending.effect.selection === 'manual'))
    || (pending.kind === 'destroy' && pending.effect.type === 'destroy' && pending.effect.selection === 'manual'
      && isInteger(pending.effect.count, 1) && isInteger(pending.remaining, 1) && isInteger(pending.destroyed));
}

function isSession(value: unknown): value is AdventureSession {
  if (!isRecord(value) || !isRecord(value.run) || !isRecord(value.reward)
    || !isInteger(value.randomState) || value.randomState >= 2 ** 32) return false;
  const { run, reward } = value;
  if (!isMap(run.map) || !isRoster(run.roster) || !isInteger(run.wins) || !isIdList(run.offers)
    || !run.offers.every(hasCard) || !isRecord(run.map)) return false;
  if (run.phase === 'encounter') {
    if (run.map.activeEncounter === null || run.offers.length || !isDraft(value.draft) || !isRecord(value.draft)
      || (value.match !== null && (value.draft.activeSeat !== null || !isMatch(value.match, false)))) return false;
  } else if (run.map.activeEncounter !== null || (run.phase !== 'map' && run.phase !== 'reward')) {
    return false;
  }
  if (run.phase === 'map' && (value.match !== null || value.draft !== null || run.offers.length)) return false;
  if (run.phase !== 'reward') return reward.offerId === null && reward.replacementId === null;
  if (value.draft !== null || !isMatch(value.match, true) || !run.offers.length || (reward.offerId !== null && (typeof reward.offerId !== 'string' || !run.offers.includes(reward.offerId)))) return false;
  return reward.replacementId === null || getRewardReplacements({ roster: run.roster, offers: run.offers }, reward.offerId)
    .some(({ id }) => id === reward.replacementId);
}

export function clearSoloState(): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.removeItem(SOLO_STATE_KEY);
  } catch (error) {
    console.error('Failed to clear Adventure save', error);
  }
}

export function saveSoloState(state: AdventureSession): void {
  if (typeof window === 'undefined') return;
  if (state.run.phase === 'victory' || state.run.phase === 'defeat') {
    clearSoloState();
    return;
  }
  try {
    window.localStorage.setItem(SOLO_STATE_KEY, JSON.stringify({ version: SOLO_STATE_VERSION, state }));
  } catch (error) {
    console.error('Failed to save Adventure', error);
  }
}

function addFocusToSchema43(state: unknown): unknown {
  if (!isRecord(state) || !isRecord(state.match) || !isRecord(state.match.sides)) return state;
  const { match } = state;
  const { player, opponent } = state.match.sides;
  if (!isRecord(player) || !isRecord(opponent)) return state;
  return { ...state, match: { ...match, sides: {
    player: { ...player, focus: BASE_FOCUS }, opponent: { ...opponent, focus: BASE_FOCUS },
  } } };
}

export function loadSoloState(): AdventureSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SOLO_STATE_KEY);
    if (!raw) return null;
    const payload: unknown = JSON.parse(raw);
    if (isRecord(payload) && (payload.version === SOLO_STATE_VERSION || payload.version === 43)) {
      const state = payload.version === 43 ? addFocusToSchema43(payload.state) : payload.state;
      if (isSession(state)) return state;
    }
  } catch {
    // Unavailable storage and broken saves both leave New Run available.
  }
  clearSoloState();
  return null;
}

export function getLongestSoloRun(): number {
  try {
    const wins = Number(window.localStorage.getItem(SOLO_BEST_KEY));
    return isInteger(wins) ? wins : 0;
  } catch {
    return 0;
  }
}

export function updateLongestSoloRun(wins: number): void {
  if (wins <= getLongestSoloRun()) return;
  try {
    window.localStorage.setItem(SOLO_BEST_KEY, String(wins));
  } catch (error) {
    console.error('Failed to save Adventure record', error);
  }
}
