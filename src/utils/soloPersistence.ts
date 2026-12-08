import type { AdventureSession } from './adventureSession';
import type { CharacterRoster, CombatCatalog } from '../types/sharedCombat';
import { getRewardReplacements } from './adventureSession';
import { MONSTER_CATALOG } from './monsterCatalog';
import { BASE_FOCUS } from './sharedCombat';
import { isIdList, isInteger, isRecord, isSavedDraft, isSavedMatch } from './sharedCombatPersistence';
import { SHARED_COMBAT_CATALOG as catalog } from './sharedCombatCatalog';

const SOLO_STATE_KEY = 'necromancer-solo-state';
const SOLO_BEST_KEY = 'massive-spell-adventure-best';
export const SOLO_STATE_VERSION = 46;

const disciplines = new Set(catalog.disciplines.map(({ id }) => id));
const locations = ['start', 'A', 'B', 'C', 'D'];
const cardDefinitions: CombatCatalog['cards'] = catalog.cards;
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

function isSession(value: unknown): value is AdventureSession {
  if (!isRecord(value) || !isRecord(value.run) || !isRecord(value.reward)
    || !isInteger(value.randomState) || value.randomState >= 2 ** 32) return false;
  const { run, reward } = value;
  if (!isMap(run.map) || !isRoster(run.roster) || !isInteger(run.wins) || !isIdList(run.offers)
    || !run.offers.every(hasCard) || !isRecord(run.map)) return false;
  if (run.phase === 'encounter') {
    if (run.map.activeEncounter === null || run.offers.length || !isSavedDraft(value.draft)
      || (value.match !== null && (value.draft.activeSeat !== null || !isSavedMatch(value.match)))) return false;
  } else if (run.map.activeEncounter !== null || (run.phase !== 'map' && run.phase !== 'reward')) {
    return false;
  }
  if (run.phase === 'map' && (value.match !== null || value.draft !== null || run.offers.length)) return false;
  if (run.phase !== 'reward') return reward.offerId === null && reward.replacementId === null;
  if (value.draft !== null || !isSavedMatch(value.match, true) || !run.offers.length || (reward.offerId !== null && (typeof reward.offerId !== 'string' || !run.offers.includes(reward.offerId)))) return false;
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

const retiredRunes: Readonly<Record<string, keyof typeof catalog.cards>> = {
  furnace: 'cinder', scorch: 'cinder', wildfire: 'cinder',
  icebound: 'rimeguard', thaw: 'rimeguard', 'glacial-ward': 'rimeguard',
  tailwind: 'gust', crosswind: 'gust', squall: 'gust',
  'hollow-grasp': 'void-shard', unmake: 'void-shard', 'void-rend': 'void-shard',
  regrowth: 'sprout', 'bark-ward': 'sprout', 'heartwood-ward': 'sprout',
  arcflash: 'spark', thunderclap: 'spark', 'storm-spark': 'spark',
};

function replaceRetiredRunes(state: unknown): unknown {
  if (!isRecord(state) || !isRecord(state.run) || !isRecord(state.run.roster)) return state;
  const { run, match, reward } = state;
  const { roster } = state.run;
  const replaceId = (id: unknown) => typeof id === 'string' && Object.hasOwn(retiredRunes, id) ? retiredRunes[id] : id;
  const replaceCard = (card: unknown) => isRecord(card) ? { ...card, definitionId: replaceId(card.definitionId) } : card;
  const groups = Array.isArray(roster.disciplines) ? roster.disciplines.map((group: unknown) =>
    isRecord(group) && Array.isArray(group.cards) ? { ...group, cards: group.cards.map(replaceCard) } : group,
  ) : roster.disciplines;
  return {
    ...state,
    run: { ...run, roster: { ...roster, disciplines: groups },
      offers: Array.isArray(run.offers) ? [...new Set(run.offers.map(replaceId))] : run.offers },
    match: isRecord(match) && isRecord(match.cards) ? { ...match,
      cards: Object.fromEntries(Object.entries(match.cards).map(([id, card]) => [id, replaceCard(card)])) } : match,
    reward: isRecord(reward) ? { ...reward, offerId: replaceId(reward.offerId) } : reward,
  };
}

function poolLegacyShields(state: unknown): unknown {
  if (!isRecord(state) || !isRecord(state.match)) return state;
  const { match } = state;
  if (!isRecord(match.sides) || !isRecord(match.cards) || !Array.isArray(match.board)) return state;
  const { player, opponent } = match.sides;
  if (!isRecord(player) || !isRecord(opponent)) return state;

  const totals = { player: 0, opponent: 0 };
  const board: unknown[][] = [];
  for (const row of match.board) {
    if (!Array.isArray(row)) return state;
    const cells: unknown[] = [];
    for (const cell of row) {
      if (cell === null) {
        cells.push(null);
        continue;
      }
      if (!isRecord(cell) || typeof cell.cardId !== 'string') return state;
      const instance = match.cards[cell.cardId];
      const { shield = 0, ...placed } = cell;
      if (!isRecord(instance) || (instance.owner !== 'player' && instance.owner !== 'opponent') || !isInteger(shield)) return state;
      totals[instance.owner] += shield;
      cells.push(placed);
    }
    board.push(cells);
  }

  return { ...state, match: { ...match, board, sides: {
    player: { ...player, shield: totals.player }, opponent: { ...opponent, shield: totals.opponent },
  } } };
}

export function loadSoloState(): AdventureSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SOLO_STATE_KEY);
    if (!raw) return null;
    const payload: unknown = JSON.parse(raw);
    if (isRecord(payload) && (payload.version === SOLO_STATE_VERSION || payload.version === 45 || payload.version === 44 || payload.version === 43)) {
      const withFocus = payload.version === 43 ? addFocusToSchema43(payload.state) : payload.state;
      const withCurrentRunes = payload.version === 43 || payload.version === 44 ? replaceRetiredRunes(withFocus) : withFocus;
      const state = payload.version === SOLO_STATE_VERSION ? withCurrentRunes : poolLegacyShields(withCurrentRunes);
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
