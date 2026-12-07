import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { advanceAdventure, createAdventureSession, getRewardReplacements, type AdventureSession } from './adventureSession';
import { getDraftOptions } from './disciplineDraft';
import { getLegalPlacementPositions } from './sharedCombat';
import { getPendingTargetPositions } from './sharedCombatEffects';
import { SHARED_COMBAT_CATALOG } from './sharedCombatCatalog';
import { loadSoloState, saveSoloState, SOLO_STATE_VERSION } from './soloPersistence';

const storageKey = 'necromancer-solo-state';
const storage = new Map<string, string>();
const catalog = SHARED_COMBAT_CATALOG;

function firstDraft() {
  return advanceAdventure(createAdventureSession(42), { type: 'travel', target: { kind: 'road', tileKey: '0,0', roadId: 'right-75' } });
}

function firstMatch() {
  let session = firstDraft();
  while (session.draft?.activeSeat) {
    const [disciplineId] = getDraftOptions(session.draft, 'player');
    session = advanceAdventure(session, { type: 'pick', disciplineId });
  }
  return advanceAdventure(session, { type: 'start-match' });
}

function chooseTarget(session: AdventureSession) {
  const [position] = getPendingTargetPositions(session.match!, catalog);
  return advanceAdventure(session, { type: 'combat', command: { type: 'select-target', seat: 'player', position } });
}

function playTo(session: AdventureSession, stop: (session: AdventureSession) => boolean) {
  for (let step = 0; step < 100 && session.run.phase === 'encounter' && !stop(session); step += 1) {
    const match = session.match!;
    if (match.pendingTarget) {
      session = chooseTarget(session);
      continue;
    }
    const placements = match.sides.player.hand.flatMap((cardId) => {
      const [position] = getLegalPlacementPositions(match, 'player', cardId, catalog);
      return position ? [{ cardId, position }] : [];
    });
    const move = placements[0];
    session = advanceAdventure(session, { type: 'combat', command: move
      ? { type: 'place-card', seat: 'player', ...move }
      : { type: 'end-turn', seat: 'player' } });
  }
  return session;
}

function reload(session: AdventureSession) {
  saveSoloState(session);
  const restored = loadSoloState();
  expect(restored).toEqual(session);
  return restored!;
}

beforeEach(() => {
  storage.clear();
  vi.stubGlobal('window', { localStorage: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  } });
});

afterEach(() => vi.unstubAllGlobals());

describe('Adventure save and resume', () => {
  it('invalidates older schemas, malformed saves and broken phase references', () => {
    storage.set(storageKey, JSON.stringify({ version: 42, state: createAdventureSession(42) }));
    expect(loadSoloState()).toBeNull();
    expect(storage.has(storageKey)).toBe(false);
    storage.set(storageKey, '{');
    expect(loadSoloState()).toBeNull();
    storage.set(storageKey, JSON.stringify({ version: SOLO_STATE_VERSION, state: { ...firstDraft(), draft: null } }));
    expect(loadSoloState()).toBeNull();
  });

  it('restores the map and draft picks without rerunning draft choices or dealing twice', () => {
    reload(createAdventureSession(42));
    const once = advanceAdventure(firstDraft(), { type: 'pick', disciplineId: 'fire' });
    expect(once.draft?.picked.player).toEqual(['fire']);
    expect(once.draft?.picked.opponent).toHaveLength(1);
    let restored = reload(once);
    while (restored.draft?.activeSeat) {
      const [disciplineId] = getDraftOptions(restored.draft, 'player');
      restored = advanceAdventure(restored, { type: 'pick', disciplineId });
    }
    const started = advanceAdventure(reload(restored), { type: 'start-match' });
    expect(started.match?.sides.player.hand).toHaveLength(3);
    expect(started.match?.sides.opponent.hand).toHaveLength(2);
    expect(advanceAdventure(reload(started), { type: 'start-match' }).match).toEqual(started.match);
  });

  it('restores a mandatory Destroy and preserves the next commands, log and random stream', () => {
    const pending = playTo(firstMatch(), ({ match }) => match?.pendingTarget?.kind === 'destroy');
    expect(pending.match?.pendingTarget?.kind).toBe('destroy');
    const restored = reload(pending);
    expect(advanceAdventure(restored, { type: 'combat', command: { type: 'end-turn', seat: 'player' } })).toBe(restored);
    const selected = chooseTarget(restored);
    expect(selected).not.toBe(restored);
    expect(selected).toEqual(chooseTarget(pending));
    const next = { type: 'combat', command: { type: 'end-turn', seat: 'player' } } as const;
    expect(advanceAdventure(reload(selected), next)).toEqual(advanceAdventure(chooseTarget(pending), next));
  });

  it('resumes an unconfirmed replacement and commits the reward once', () => {
    const won = playTo(firstMatch(), ({ run }) => run.phase === 'reward');
    expect(won.run.phase).toBe('reward');
    expect(won.run.offers).toHaveLength(3);
    const [offerId] = won.run.offers;
    const offered = advanceAdventure(reload(won), { type: 'offer', id: offerId });
    const [{ id }] = getRewardReplacements(offered.run, offerId);
    const selected = advanceAdventure(reload(offered), { type: 'replacement', id });
    const swapped = advanceAdventure(reload(selected), { type: 'confirm-reward' });
    expect(swapped.run.phase).toBe('map');
    expect(swapped.run.wins).toBe(1);
    expect(swapped.run.roster.disciplines.flatMap(({ cards }) => cards).find((card) => card.id === id)?.definitionId).toBe(offerId);
    expect(reload(swapped).reward).toEqual({ offerId: null, replacementId: null });
    expect(advanceAdventure(swapped, { type: 'confirm-reward' })).toBe(swapped);
  });
});
