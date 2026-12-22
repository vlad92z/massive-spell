import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlacedCard } from '../types/sharedCombat';
import { advanceAdventure, createAdventureSession, type AdventureSession } from './adventureSession';
import { getDraftOptions } from './disciplineDraft';
import { localCombatEngine } from './localCombatEngine';
import { getLegalPlacementPositions } from './sharedCombatQueries';
import { applyMatchCommand } from './sharedCombat';
import { getPendingTargetPositions } from './sharedCombatEffects';
import { EFFECT_TEST_CATALOG } from './sharedCombatEffects.fixture';
import { LINE_CONTROL_CATALOG, SHARED_COMBAT_CATALOG } from './sharedCombatCatalog';
import { loadSoloState, saveSoloState, SOLO_STATE_VERSION } from './soloPersistence';

const storageKey = 'necromancer-solo-state';
const storage = new Map<string, string>();
const catalog = SHARED_COMBAT_CATALOG;

function firstDraft() {
  return advanceAdventure(createAdventureSession(42), { type: 'travel', target: { kind: 'road', tileKey: '0,0', roadId: 'right-75' } });
}

function firstMatch(legacy = false) {
  let session = firstDraft();
  while (session.draft?.activeSeat) {
    const [disciplineId] = getDraftOptions(session.draft, 'player');
    session = advanceAdventure(session, { type: 'pick', disciplineId });
    while (session.draft?.activeSeat === 'opponent') session = advanceAdventure(session, { type: 'opponent-draft-pick' });
  }
  if (!legacy) return advanceAdventure(session, { type: 'start-match' });
  return advanceAdventure(session, { type: 'start-match' }, {
    combatEngine: (request) => localCombatEngine(request.type === 'start-match' ? { ...request, rules: undefined } : request),
  }) as AdventureSession;
}

function chooseTarget(session: AdventureSession) {
  const [position] = getPendingTargetPositions(session.match!, catalog);
  return advanceAdventure(session, { type: 'combat', command: { type: 'select-target', seat: 'player', position } });
}

function pendingScorchFromOldCatalogue() {
  const session = firstMatch(true);
  const match = session.match!;
  const { player, opponent } = match.sides;
  const scorch = [...player.hand, ...player.drawPile].find((id) => match.cards[id].definitionId === 'cinder')!;
  const target = opponent.hand[0];
  const hand = player.hand.includes(scorch) ? player.hand : [scorch, ...player.hand.slice(1)];
  const drawPile = player.drawPile.map((id) => id === scorch ? player.hand[0] : id);
  const board: (PlacedCard | null)[][] = match.board.map((row) => [...row]);
  board[0][0] = { cardId: target, power: 1, shield: 2 };
  const staged = { ...match, board, rules: { ...match.rules, firstTurnFocus: undefined, skipOpeningAttack: true },
    cards: { ...match.cards, [scorch]: { ...match.cards[scorch], definitionId: 'scorch' } }, sides: {
    player: { ...player, hand, drawPile, focus: 5 }, opponent: { ...opponent, hand: opponent.hand.slice(1) },
  } };
  const previousCatalogue = { ...catalog, cards: { ...catalog.cards, scorch: {
    id: 'scorch', name: 'Scorch', disciplineId: 'fire', power: 2, shield: 0,
    cast: { type: 'destroy', selection: 'manual', count: 1, filter: { owner: 'enemy', maxPower: { value: 2, inclusive: true } } },
  } } } as const;
  return { ...session, match: applyMatchCommand(staged, {
    type: 'place-card', seat: 'player', cardId: scorch, position: { row: 0, column: 1 },
  }, previousCatalogue, () => 0.99) };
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
    expect(once.draft?.picked.opponent).toHaveLength(0);
    expect(once.draft?.activeSeat).toBe('opponent');
    let restored = advanceAdventure(reload(once), { type: 'opponent-draft-pick' });
    expect(restored.draft?.picked.opponent).toHaveLength(1);
    while (restored.draft?.activeSeat) {
      const [disciplineId] = getDraftOptions(restored.draft, 'player');
      restored = advanceAdventure(restored, { type: 'pick', disciplineId });
      while (restored.draft?.activeSeat === 'opponent') restored = advanceAdventure(restored, { type: 'opponent-draft-pick' });
    }
    const started = advanceAdventure(reload(restored), { type: 'start-match' });
    expect(started.match?.sides.player.hand).toHaveLength(4);
    expect(started.match?.sides.opponent.hand).toHaveLength(3);
    expect(advanceAdventure(reload(started), { type: 'start-match' }).match).toEqual(started.match);
  });

  it('resolves a saved Scorch Destroy after the catalogue changes and preserves the next commands', () => {
    const pending = pendingScorchFromOldCatalogue();
    expect(pending.match?.pendingTarget?.kind).toBe('destroy');
    storage.set(storageKey, JSON.stringify({ version: 44, state: pending }));
    const restored = loadSoloState()!;
    const source = pending.match!.pendingTarget!.sourceId;
    expect(restored.match?.cards[source].definitionId).toBe('cinder');
    expect(restored.match?.board[0][0]?.shield).toBe(2);
    expect(advanceAdventure(restored, { type: 'combat', command: { type: 'end-turn', seat: 'player' } })).toBe(restored);
    expect(advanceAdventure(restored, { type: 'combat', command: { type: 'draw-card', seat: 'player' } })).toBe(restored);
    const selected = chooseTarget(restored);
    expect(selected).not.toBe(restored);
    expect(selected.match?.board[0][0]).toBeNull();
    expect(selected.match?.board[0][1]?.power).toBe(2);
    const next = { type: 'combat', command: { type: 'end-turn', seat: 'player' } } as const;
    const ended = advanceAdventure(reload(selected), next);
    expect(ended).toEqual(advanceAdventure(selected, next));
    expect(ended.match?.combatLog.at(-1)?.events).toContainEqual(expect.objectContaining({ type: 'attack-skipped' }));
  });

  it('gives schema 43 matches their initial Focus without dealing again or replaying a pending Cast', () => {
    const pending = pendingScorchFromOldCatalogue();
    expect(pending.match?.pendingTarget?.kind).toBe('destroy');
    const withoutFocus = (side: NonNullable<AdventureSession['match']>['sides']['player']) => ({ ...side, focus: undefined });
    const legacy = { ...pending, match: { ...pending.match, sides: {
      player: withoutFocus(pending.match!.sides.player), opponent: withoutFocus(pending.match!.sides.opponent),
    } } };
    storage.set(storageKey, JSON.stringify({ version: 43, state: legacy }));
    const resumed = loadSoloState()!;
    const source = pending.match!.pendingTarget!.sourceId;
    expect(resumed.match?.cards[source].definitionId).toBe('cinder');
    expect(resumed.match?.board[0][0]).toEqual({ cardId: pending.match?.board[0][0]?.cardId, power: 1, shield: 2 });
    expect(resumed.match?.board[0][1]).toEqual(pending.match?.board[0][1]);
    expect(resumed.match?.sides).toEqual({
      player: { ...pending.match!.sides.player, focus: 5 }, opponent: { ...pending.match!.sides.opponent, focus: 5 },
    });
    expect(resumed.match?.combatLog).toEqual(pending.match?.combatLog);
    expect(resumed.randomState).toBe(pending.randomState);
    expect(chooseTarget(resumed).match?.pendingTarget).toBeNull();
  });

  it('restores spent Focus and the paid Draw log', () => {
    const drawn = advanceAdventure(firstMatch(true), { type: 'combat', command: { type: 'draw-card', seat: 'player' } });
    expect(drawn.match?.sides.player.focus).toBe(2);
    expect(drawn.match?.combatLog.at(-1)?.action).toBe('draw-card');
    reload(drawn);
  });

  it('restores Unmake’s Power and the discard trigger after an overflowing Draw', () => {
    const session = firstMatch(true);
    const match = session.match!;
    const unmake = Object.values(match.cards).find(({ definitionId }) => definitionId === 'void-shard')!;
    const { player } = match.sides;
    const owner = match.sides[unmake.owner];
    const playerCards = [...player.hand, ...player.drawPile].filter((id) => id !== unmake.id);
    const board = match.board.map((row) => [...row]);
    board[0][0] = { cardId: unmake.id, power: 1, shield: 0 };
    const ready = { ...match, board, cards: { ...match.cards, [unmake.id]: { ...unmake, definitionId: 'unmake' } }, sides: { ...match.sides,
      [unmake.owner]: { ...owner, hand: owner.hand.filter((id) => id !== unmake.id), drawPile: owner.drawPile.filter((id) => id !== unmake.id) },
      player: { ...player, hand: playerCards.slice(0, match.rules.handLimit), drawPile: playerCards.slice(match.rules.handLimit) },
    } };
    const previous = { ...catalog, cards: { ...catalog.cards, unmake: EFFECT_TEST_CATALOG.cards.unmake } };
    const drawn = applyMatchCommand(ready, { type: 'draw-card', seat: 'player' }, previous, () => 0.99);
    storage.set(storageKey, JSON.stringify({ version: 44, state: { ...session, match: drawn } }));
    const resumed = loadSoloState()!;
    expect(resumed.match?.cards[unmake.id].definitionId).toBe('void-shard');
    expect(resumed.match?.board[0][0]?.power).toBe(2);
    expect(resumed.match?.combatLog.at(-1)?.events).toContainEqual(expect.objectContaining({ type: 'effect-triggered', trigger: 'discard' }));
    reload(resumed);
  });

  it('commits each opponent action separately and resumes from the next action', () => {
    const start = firstMatch();
    const opponentStep = { type: 'opponent-step' } as const;
    expect(advanceAdventure(start, opponentStep)).toBe(start);

    const opening = start.match!;
    const cardId = opening.sides.player.hand.find((id) => getLegalPlacementPositions(opening, 'player', id, LINE_CONTROL_CATALOG).length)!;
    const [position] = getLegalPlacementPositions(opening, 'player', cardId, LINE_CONTROL_CATALOG);
    const opponentTurn = advanceAdventure(start, { type: 'combat', command: { type: 'place-card', seat: 'player', cardId, position } });
    expect(opponentTurn.match?.activeSeat).toBe('opponent');
    expect(opponentTurn.match?.combatLog.some(({ action, seat }) => action === 'place-card' && seat === 'opponent')).toBe(false);
    const placed = advanceAdventure(reload(opponentTurn), opponentStep);
    expect(placed).toEqual(advanceAdventure(opponentTurn, opponentStep));
    expect(placed.match?.combatLog[opponentTurn.match!.combatLog.length]).toMatchObject({ action: 'place-card', seat: 'opponent' });
    reload(placed);
    if (placed.match?.pendingTarget) {
      expect(advanceAdventure(reload(placed), opponentStep)).toEqual(advanceAdventure(placed, opponentStep));
    } else {
      expect(placed.match?.activeSeat).toBe('player');
      expect(advanceAdventure(placed, opponentStep)).toBe(placed);
    }
  });

  it('resumes an unconfirmed replacement and commits the reward once', () => {
    const session = firstMatch(true);
    const match = session.match!;
    const [attacker, ...hand] = match.sides.player.hand;
    const board = match.board.map((row) => [...row]);
    board[0][0] = { cardId: attacker, power: 4, shield: 0 };
    const staged = { ...match, completedTurns: 2, board, sides: { ...match.sides,
      player: { ...match.sides.player, hand }, opponent: { ...match.sides.opponent, health: 1 },
    } };
    const command = { type: 'end-turn', seat: 'player' } as const;
    const won = advanceAdventure({ ...session, match: staged }, { type: 'combat', command });
    expect(won.run.phase).toBe('map');
    const id = 'fire-1';
    const savedReward = {
      ...won, run: { ...won.run, phase: 'reward', offers: ['wildfire'] },
      match: applyMatchCommand(staged, command, catalog, () => 0.99),
      reward: { offerId: 'wildfire', replacementId: id },
    };
    storage.set(storageKey, JSON.stringify({ version: 44, state: savedReward }));
    const selected = loadSoloState()!;
    expect(selected.reward).toEqual({ offerId: 'cinder', replacementId: id });
    expect(selected.run.offers).toEqual(['cinder']);
    const swapped = advanceAdventure(reload(selected), { type: 'confirm-reward' });
    expect(swapped.run.phase).toBe('map');
    expect(swapped.run.wins).toBe(1);
    expect(swapped.run.roster.disciplines.flatMap(({ cards }) => cards).find((card) => card.id === id)?.definitionId).toBe('cinder');
    expect(reload(swapped).reward).toEqual({ offerId: null, replacementId: null });
    expect(advanceAdventure(swapped, { type: 'confirm-reward' })).toBe(swapped);
  });
});
