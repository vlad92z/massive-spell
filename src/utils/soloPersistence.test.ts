import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { advanceAdventure, createAdventureSession, getRewardReplacements, type AdventureSession } from './adventureSession';
import { getDraftOptions } from './disciplineDraft';
import { applyMatchCommand, canDrawMatchCard, getLegalPlacementPositions } from './sharedCombat';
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

function pendingScorchFromOldCatalogue() {
  const session = firstMatch();
  const match = session.match!;
  const { player, opponent } = match.sides;
  const scorch = [...player.hand, ...player.drawPile].find((id) => match.cards[id].definitionId === 'scorch')!;
  const target = opponent.hand[0];
  const hand = player.hand.includes(scorch) ? player.hand : [scorch, ...player.hand.slice(1)];
  const drawPile = player.drawPile.map((id) => id === scorch ? player.hand[0] : id);
  const board = match.board.map((row) => [...row]);
  board[0][0] = { cardId: target, power: 1, shield: 2 };
  const staged = { ...match, board, sides: {
    player: { ...player, hand, drawPile }, opponent: { ...opponent, hand: opponent.hand.slice(1) },
  } };
  const previousCatalogue = { ...catalog, cards: { ...catalog.cards, scorch: {
    id: 'scorch', name: 'Scorch', disciplineId: 'fire', power: 2, shield: 0,
    cast: { type: 'destroy', selection: 'manual', count: 1, filter: { owner: 'enemy', maxPower: { value: 2, inclusive: true } } },
  } } } as const;
  return { ...session, match: applyMatchCommand(staged, {
    type: 'place-card', seat: 'player', cardId: scorch, position: { row: 0, column: 1 },
  }, previousCatalogue, () => 0.99) };
}

function playTo(session: AdventureSession, stop: (session: AdventureSession) => boolean) {
  for (let step = 0; step < 100 && session.run.phase === 'encounter' && !stop(session); step += 1) {
    const match = session.match!;
    if (match.activeSeat === 'opponent') {
      session = advanceAdventure(session, { type: 'opponent-step' });
      continue;
    }
    if (match.pendingTarget) {
      session = chooseTarget(session);
      continue;
    }
    const placements = match.sides.player.hand.flatMap((cardId) => {
      const [position] = getLegalPlacementPositions(match, 'player', cardId, catalog);
      return position ? [{ cardId, position }] : [];
    });
    const move = placements[0];
    const shouldDraw = match.sides.player.hand.length < match.rules.handLimit && canDrawMatchCard(match, 'player');
    session = advanceAdventure(session, { type: 'combat', command: move
      ? { type: 'place-card', seat: 'player', ...move }
      : { type: shouldDraw ? 'draw-card' : 'end-turn', seat: 'player' } });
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
    expect(started.match?.sides.player.hand).toHaveLength(5);
    expect(started.match?.sides.opponent.hand).toHaveLength(5);
    expect(advanceAdventure(reload(started), { type: 'start-match' }).match).toEqual(started.match);
  });

  it('resolves a saved Scorch Destroy after the catalogue changes and preserves the next commands', () => {
    const pending = pendingScorchFromOldCatalogue();
    expect(pending.match?.pendingTarget?.kind).toBe('destroy');
    const restored = reload(pending);
    expect(advanceAdventure(restored, { type: 'combat', command: { type: 'end-turn', seat: 'player' } })).toBe(restored);
    expect(advanceAdventure(restored, { type: 'combat', command: { type: 'draw-card', seat: 'player' } })).toBe(restored);
    const selected = chooseTarget(restored);
    expect(selected).not.toBe(restored);
    expect(selected.match?.board[0][0]).toBeNull();
    expect(selected.match?.board[0][1]?.power).toBe(2);
    expect(selected).toEqual(chooseTarget(pending));
    const next = { type: 'combat', command: { type: 'end-turn', seat: 'player' } } as const;
    expect(advanceAdventure(reload(selected), next)).toEqual(advanceAdventure(chooseTarget(pending), next));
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
    expect(resumed).toEqual({ ...pending, match: { ...pending.match, sides: {
      player: { ...pending.match!.sides.player, focus: 5 }, opponent: { ...pending.match!.sides.opponent, focus: 5 },
    } } });
    expect(chooseTarget(resumed).match?.pendingTarget).toBeNull();
  });

  it('restores spent Focus and the paid Draw log', () => {
    const drawn = advanceAdventure(firstMatch(), { type: 'combat', command: { type: 'draw-card', seat: 'player' } });
    expect(drawn.match?.sides.player.focus).toBe(4);
    expect(drawn.match?.combatLog.at(-1)?.action).toBe('draw-card');
    reload(drawn);
  });

  it('restores Unmake’s Power and the discard trigger after an overflowing Draw', () => {
    const session = firstMatch();
    const match = session.match!;
    const unmake = Object.values(match.cards).find(({ definitionId }) => definitionId === 'unmake')!;
    const { player } = match.sides;
    const owner = match.sides[unmake.owner];
    const playerCards = [...player.hand, ...player.drawPile].filter((id) => id !== unmake.id);
    const board = match.board.map((row) => [...row]);
    board[0][0] = { cardId: unmake.id, power: 1, shield: 0 };
    const ready = { ...match, board, sides: { ...match.sides,
      [unmake.owner]: { ...owner, hand: owner.hand.filter((id) => id !== unmake.id), drawPile: owner.drawPile.filter((id) => id !== unmake.id) },
      player: { ...player, hand: playerCards.slice(0, match.rules.handLimit), drawPile: playerCards.slice(match.rules.handLimit) },
    } };
    const drawn = advanceAdventure({ ...session, match: ready }, { type: 'combat', command: { type: 'draw-card', seat: 'player' } });
    expect(drawn.match?.board[0][0]?.power).toBe(2);
    expect(drawn.match?.combatLog.at(-1)?.events).toContainEqual(expect.objectContaining({ type: 'effect-triggered', trigger: 'discard' }));
    reload(drawn);
  });

  it('commits each opponent action separately and resumes from the next action', () => {
    const start = firstMatch();
    const opponentStep = { type: 'opponent-step' } as const;
    expect(advanceAdventure(start, opponentStep)).toBe(start);

    const opponentTurn = advanceAdventure(start, { type: 'combat', command: { type: 'end-turn', seat: 'player' } });
    expect(opponentTurn.match?.activeSeat).toBe('opponent');
    expect(opponentTurn.match?.combatLog.some(({ action, seat }) => action === 'place-card' && seat === 'opponent')).toBe(false);
    const placed = advanceAdventure(reload(opponentTurn), opponentStep);
    expect(placed).toEqual(advanceAdventure(opponentTurn, opponentStep));
    expect(placed.match?.combatLog).toHaveLength(opponentTurn.match!.combatLog.length + 1);
    expect(placed.match?.combatLog.at(-1)).toMatchObject({ action: 'place-card', seat: 'opponent' });
    expect(placed.match?.activeSeat).toBe('opponent');
    expect(advanceAdventure(reload(placed), opponentStep)).toEqual(advanceAdventure(placed, opponentStep));

    const match = placed.match!;
    const readyToDraw = { ...placed, match: { ...match, sides: {
      ...match.sides, opponent: { ...match.sides.opponent, focus: 1 },
    } } };
    const drawn = advanceAdventure(reload(readyToDraw), opponentStep);
    expect(drawn.match?.sides.opponent.hand).toHaveLength(match.sides.opponent.hand.length + 1);
    expect(drawn.match?.combatLog.at(-1)).toMatchObject({ action: 'draw-card', seat: 'opponent' });
    expect(drawn.match?.activeSeat).toBe('opponent');
    expect(advanceAdventure(reload(drawn), opponentStep).match?.activeSeat).toBe('player');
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
