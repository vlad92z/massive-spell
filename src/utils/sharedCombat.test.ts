import { describe, expect, it } from 'vitest';
import type { CharacterRoster, CombatCatalog, MatchEntry, MatchSeat, PlaceCardCommand, PlacedCard, SharedMatch } from '../types/sharedCombat';
import { createCombatPreviewStore, PREVIEW_COMBAT_CATALOG } from '../state/stores/combatPreviewStore';
import { applyMatchCommand, createSharedMatch, getBoardPower, getLegalPlacementPositions, placeMatchCard as applyPlacement } from './sharedCombat';
import { getPendingDestroyPositions } from './sharedCombatEffects';

const catalog = PREVIEW_COMBAT_CATALOG;
const seats: readonly MatchSeat[] = ['player', 'opponent'];
const roster: CharacterRoster = {
  name: 'Test character',
  maxHealth: 10,
  disciplines: catalog.disciplines.map(({ id }) => {
    const definition = Object.values(catalog.cards).find((card) => card.disciplineId === id)!;
    return { disciplineId: id, cards: Array.from({ length: 5 }, (_, index) => ({ id: `${definition.id}-${index}`, definitionId: definition.id })) };
  }),
};

function placeMatchCard(match: SharedMatch, command: PlaceCardCommand, cards: CombatCatalog, random = () => 0.99) {
  return applyPlacement(match, command, cards, random);
}
const entries: Record<MatchSeat, MatchEntry> = {
  player: { roster, draftedDisciplines: ['fire', 'life', 'wind'] },
  opponent: { roster, draftedDisciplines: ['frost', 'void', 'lightning'] },
};

function expectOneZonePerCard(match: SharedMatch) {
  const ids = seats.flatMap((seat) => {
    const { drawPile, hand, discardPile } = match.sides[seat];
    const ownedZones = [...drawPile, ...hand, ...discardPile];
    expect(ownedZones.every((id) => match.cards[id].owner === seat)).toBe(true);
    return ownedZones;
  });
  for (const cell of match.board.flat()) {
    if (cell) ids.push(cell.cardId);
  }
  expect(ids.sort()).toEqual(Object.keys(match.cards).sort());
}

describe('shared combat', () => {
  it('creates two legal 15-card match decks with unique instances at full health', () => {
    const match = createSharedMatch(entries, catalog, () => 0.99);
    expect(match.board.map((row) => row.length)).toEqual([4, 4, 4, 4]);
    expect(match.board.flat().every((cell) => cell === null)).toBe(true);
    expect(match.activeSeat).toBe('player');
    expect(match.rules).toMatchObject({ roundLimit: 40, skipOpeningAttack: true, handLimit: 6 });
    for (const seat of seats) {
      const { hand, drawPile, discardPile, health, maxHealth } = match.sides[seat];
      expect(hand).toHaveLength(seat === match.activeSeat ? 3 : 2);
      expect(drawPile).toHaveLength(seat === match.activeSeat ? 12 : 13);
      expect(discardPile).toEqual([]);
      expect(health).toBe(maxHealth);
      for (const disciplineId of entries[seat].draftedDisciplines) {
        expect([...hand, ...drawPile].filter((id) => (
          Object.values(catalog.cards).some((card) => card.id === match.cards[id].definitionId && card.disciplineId === disciplineId)
        ))).toHaveLength(5);
      }
    }
    expect(match.cards[match.sides.player.hand[0]].definitionId).toBe(match.cards[match.sides.player.hand[1]].definitionId);
    expect(match.sides.player.hand[0]).not.toBe(match.sides.player.hand[1]);
    expectOneZonePerCard(match);
    expect(JSON.parse(JSON.stringify(match))).toEqual(match);
    expect(createSharedMatch(entries, catalog, () => 0.99)).toEqual(match);
    expect(createSharedMatch(entries, catalog, () => 0).sides.player.hand).not.toEqual(match.sides.player.hand);
  });

  it('validates draft membership, exclusivity, and roster composition', () => {
    expect(() => createSharedMatch({
      ...entries, opponent: { roster, draftedDisciplines: ['fire', 'void', 'lightning'] },
    }, catalog, () => 0)).toThrow('exclusive');
    expect(() => createSharedMatch({
      ...entries, player: { roster, draftedDisciplines: ['fire', 'fire', 'wind'] },
    }, catalog, () => 0)).toThrow('three distinct');
    expect(() => createSharedMatch({
      ...entries, player: { ...entries.player, roster: { ...roster, disciplines: roster.disciplines.slice(1) } },
    }, catalog, () => 0)).toThrow('six distinct');
    const shortRoster = { ...roster, disciplines: roster.disciplines.map((group) => ({ ...group, cards: group.cards.slice(1) })) };
    expect(() => createSharedMatch({
      ...entries, player: { ...entries.player, roster: shortRoster },
    }, catalog, () => 0)).toThrow('five cards');
  });

  it('places a card on a rectangular board and derives Power from its owner', () => {
    const shieldCatalog = { ...catalog, cards: { ...catalog.cards, rimeguard: { ...catalog.cards.rimeguard, shield: 2 } } };
    const match = createSharedMatch(entries, shieldCatalog, () => 0.99, { rows: 3, columns: 5, firstSeat: 'opponent' });
    const [cardId] = match.sides.opponent.hand;
    const position = { row: 2, column: 4 };
    expect(match.board.map((row) => row.length)).toEqual([5, 5, 5]);
    expect(getLegalPlacementPositions(match, 'opponent', cardId, shieldCatalog)).toHaveLength(15);

    const placed = placeMatchCard(match, { seat: 'opponent', cardId, position }, shieldCatalog);

    expect(placed.board[2][4]).toEqual({ cardId, power: 1, shield: 2 });
    expect(placed.sides.opponent.hand).not.toContain(cardId);
    expect(placed.sides.opponent.drawPile).toEqual(match.sides.opponent.drawPile);
    expect(getBoardPower(placed, 'opponent')).toBe(1);
    expect(getBoardPower(placed, 'player')).toBe(0);
    expect(getLegalPlacementPositions(placed, 'opponent', placed.sides.opponent.hand[0], shieldCatalog)).toHaveLength(14);
    expect(getLegalPlacementPositions(placed, 'opponent', cardId, shieldCatalog)).toEqual([]);
    expect(match.board[2][4]).toBeNull();
    expect(match.sides.opponent.hand).toContain(cardId);
    expectOneZonePerCard(placed);
  });

  it('leaves the preview store state intact for invalid placements', () => {
    const store = createCombatPreviewStore();
    const { match, dispatch } = store.getState();
    const placeCard = (command: Parameters<typeof placeMatchCard>[1]) => dispatch({ type: 'place-card', ...command });
    const [cardId, secondCard] = match.sides.player.hand;
    const position = { row: 0, column: 0 };

    placeCard({ seat: 'player', cardId, position: { row: 0, column: 4 } });
    placeCard({ seat: 'player', cardId, position: { row: 0.5, column: 0 } });
    placeCard({ seat: 'player', cardId: match.sides.player.drawPile[0], position });
    placeCard({ seat: 'player', cardId: match.sides.opponent.hand[0], position });
    placeCard({ seat: 'opponent', cardId: match.sides.opponent.hand[0], position });
    expect(store.getState().match).toBe(match);

    placeCard({ seat: 'player', cardId, position });
    const placed = store.getState().match;
    expect(placed).not.toBe(match);
    placeCard({ seat: 'player', cardId, position: { row: 0, column: 1 } });
    placeCard({ seat: 'player', cardId: secondCard, position });
    expect(store.getState().match).toBe(placed);
    expectOneZonePerCard(placed);
    expect(createCombatPreviewStore().getState().match).toEqual(match);
  });
});

function endTurn(match: SharedMatch, seat = match.activeSeat, random = () => 0.99) {
  return applyMatchCommand(match, { type: 'end-turn', seat }, catalog, random);
}

describe('plain match turns', () => {
  it('plays a complete match from the preview store with legal opponent turns', () => {
    const store = createCombatPreviewStore();
    const { dispatch, match: initial } = store.getState();
    expect(initial.sides.player.hand).toHaveLength(3);
    expect(initial.sides.opponent.hand).toHaveLength(2);
    expect(endTurn(initial, 'opponent')).toBe(initial);

    function playAllPlayerCards() {
      for (const cardId of store.getState().match.sides.player.hand) {
        const [position] = getLegalPlacementPositions(store.getState().match, 'player', cardId, catalog);
        if (position) dispatch({ type: 'place-card', seat: 'player', cardId, position });
        while (store.getState().match.pendingDestroy) {
          const [target] = getPendingDestroyPositions(store.getState().match, catalog);
          dispatch({ type: 'select-target', seat: 'player', position: target });
        }
      }
    }

    playAllPlayerCards();
    expect(getBoardPower(store.getState().match, 'player')).toBe(9);
    dispatch({ type: 'end-turn', seat: 'player' });
    const secondRound = store.getState().match;
    expect(secondRound.completedTurns).toBe(2);
    expect(secondRound.sides.opponent.health).toBe(initial.sides.opponent.health);
    expect(getBoardPower(secondRound, 'opponent')).toBe(3);
    expect(secondRound.sides.player.health).toBe(initial.sides.player.health - 3);
    expect(secondRound.sides.player.hand).toHaveLength(1);
    expect(secondRound.sides.opponent.drawPile).toHaveLength(12);
    expectOneZonePerCard(secondRound);

    playAllPlayerCards();
    dispatch({ type: 'end-turn', seat: 'player' });
    playAllPlayerCards();
    dispatch({ type: 'end-turn', seat: 'player' });
    const victory = store.getState().match;
    expect(victory.result).toEqual({ reason: 'health', winner: 'player' });
    expect(victory.sides.opponent.health).toBe(0);
    expect(victory.completedTurns).toBe(5);
    dispatch({ type: 'end-turn', seat: 'player' });
    expect(store.getState().match).toBe(victory);
    expectOneZonePerCard(victory);
  });

  it('keeps the sixth card and discards the seventh without changing the kept hand', () => {
    let match = createSharedMatch(entries, catalog, () => 0.99);
    for (let round = 0; round < 3; round += 1) match = endTurn(endTurn(match));
    const fullHand = match.sides.player.hand;
    const [overflow] = match.sides.player.drawPile;
    expect(fullHand).toHaveLength(6);
    expect(match.sides.player.discardPile).toEqual([]);

    match = endTurn(endTurn(match));
    expect(match.sides.player.hand).toEqual(fullHand);
    expect(match.sides.player.discardPile).toEqual([overflow]);
    expectOneZonePerCard(match);
  });

  it('reshuffles discard only on an empty draw and keeps cards in play out of circulation', () => {
    const initial = createSharedMatch(entries, catalog, () => 0.99);
    const [cardId] = initial.sides.player.hand;
    const placed = placeMatchCard(initial, { seat: 'player', cardId, position: { row: 0, column: 0 } }, catalog);
    const player = placed.sides.player;
    const discardPile = player.drawPile;
    const waiting = endTurn({ ...placed, sides: { ...placed.sides, player: { ...player, drawPile: [], discardPile } } });
    expect(waiting.sides.player.discardPile).toEqual(discardPile);

    const next = endTurn(waiting, 'opponent', () => 0);
    expect(next.sides.player.hand).toEqual([...player.hand, discardPile[1]]);
    expect(next.sides.player.drawPile).toHaveLength(discardPile.length - 1);
    expect(next.sides.player.discardPile).toEqual([]);
    expect(next.board[0][0]?.cardId).toBe(cardId);
    expectOneZonePerCard(next);
  });

  it.each(['defeat', 'draw'] as const)('can end turns on a full board and resolves a two-round %s timeout', (timeoutOutcome) => {
    let match = createSharedMatch(entries, catalog, () => 0.99, { rows: 1, columns: 1, roundLimit: 2, timeoutOutcome });
    const [cardId] = match.sides.player.hand;
    match = placeMatchCard(match, { seat: 'player', cardId, position: { row: 0, column: 0 } }, catalog);
    expect(getLegalPlacementPositions(match, 'player', match.sides.player.hand[0], catalog)).toEqual([]);
    for (let turn = 0; turn < 3; turn += 1) match = endTurn(match);
    expect(match.result).toBeNull();
    const playerHand = match.sides.player.hand;

    match = endTurn(match);
    expect(match.completedTurns).toBe(4);
    expect(match.sides.player.hand).toEqual(playerHand);
    expect(match.result).toEqual({ reason: 'timeout', winner: timeoutOutcome === 'defeat' ? 'opponent' : null });
  });

  it('awards a kill on the round limit before applying a timeout', () => {
    let match = createSharedMatch({
      ...entries, opponent: { ...entries.opponent, roster: { ...roster, maxHealth: 3 } },
    }, catalog, () => 0.99, { firstSeat: 'opponent', roundLimit: 2 });
    for (let turn = 0; turn < 3; turn += 1) match = endTurn(match);
    const cardId = match.sides.player.hand[0];
    match = placeMatchCard(match, { seat: 'player', cardId, position: { row: 0, column: 0 } }, catalog);

    const result = endTurn(match);
    expect(result.completedTurns).toBe(4);
    expect(result.result).toEqual({ reason: 'health', winner: 'player' });
    expect(getLegalPlacementPositions(result, 'player', result.sides.player.hand[0], catalog)).toEqual([]);
  });
});

function withBoard(match: SharedMatch, cells: readonly ({ row: number; column: number } & PlacedCard)[]): SharedMatch {
  const board = match.board.map((row) => [...row]);
  const placedIds = new Set(cells.map(({ cardId }) => cardId));
  for (const { row, column, ...card } of cells) board[row][column] = card;
  const sides = { ...match.sides };
  for (const seat of seats) {
    const side = sides[seat];
    sides[seat] = {
      ...side, hand: side.hand.filter((id) => !placedIds.has(id)), drawPile: side.drawPile.filter((id) => !placedIds.has(id)),
    };
  }
  return { ...match, board, sides };
}

describe('placement and Cast effects', () => {
  const origin = { row: 0, column: 0 };

  it('consumes the only legal target on a full board and absorbs its current Power with its own Shield', () => {
    const cards: CombatCatalog = { ...catalog, cards: { ...catalog.cards, cinder: {
      ...catalog.cards.cinder, power: 2, shield: 1, consume: {
        owner: 'friendly', disciplineId: 'fire', minPower: { value: 5, inclusive: true }, maxPower: { value: 6, inclusive: false },
      },
    } } };
    const initial = createSharedMatch(entries, cards, () => 0.99, { rows: 2, columns: 2 });
    const [cardId, eligible, tooStrong] = initial.sides.player.hand;
    const [enemy] = initial.sides.opponent.hand;
    const otherDiscipline = initial.sides.player.drawPile.find((id) => initial.cards[id].definitionId === 'sprout')!;
    expect(getLegalPlacementPositions(initial, 'player', cardId, cards)).toEqual([]);
    const match = withBoard(initial, [
      { ...origin, cardId: eligible, power: 5, shield: 3 },
      { row: 0, column: 1, cardId: tooStrong, power: 6, shield: 0 },
      { row: 1, column: 0, cardId: enemy, power: 5, shield: 0 },
      { row: 1, column: 1, cardId: otherDiscipline, power: 5, shield: 0 },
    ]);
    expect(getLegalPlacementPositions(match, 'player', cardId, cards)).toEqual([origin]);
    const consumed = placeMatchCard(match, { seat: 'player', cardId, position: origin }, cards);
    expect(consumed.board[0][0]).toEqual({ cardId, power: 7, shield: 1 });
    expect(consumed.sides.player.discardPile).toEqual([eligible]);
    expect(consumed.combatLog.at(-1)?.events).toContainEqual(expect.objectContaining({
      type: 'card-removed', cardId: eligible, position: origin, reason: 'consume', sourceId: cardId,
    }));
    expectOneZonePerCard(consumed);
  });

  it('requires both available targets of a five-target Destroy and awards Power for two direct removals', () => {
    const cards: CombatCatalog = { ...catalog, cards: { ...catalog.cards, cinder: {
      ...catalog.cards.cinder, cast: { type: 'destroy', selection: 'manual', count: 5, filter: { owner: 'enemy' }, powerPerDestroyed: 1 },
    } } };
    const initial = createSharedMatch(entries, cards, () => 0.99);
    const [cardId, other] = initial.sides.player.hand;
    const [first, second] = initial.sides.opponent.hand;
    const firstPosition = { row: 0, column: 1 };
    const secondPosition = { row: 1, column: 1 };
    const match = withBoard(initial, [
      { ...firstPosition, cardId: first, power: 1, shield: 2 },
      { ...secondPosition, cardId: second, power: 1, shield: 2 },
    ]);
    const played = placeMatchCard(match, { seat: 'player', cardId, position: origin }, cards);
    expect(played.pendingDestroy?.remaining).toBe(5);
    expect(getPendingDestroyPositions(played, cards)).toEqual([firstPosition, secondPosition]);
    expect(endTurn(played)).toBe(played);
    expect(placeMatchCard(played, { seat: 'player', cardId: other, position: { row: 3, column: 3 } }, cards)).toBe(played);
    const select = (state: SharedMatch, position: typeof origin, seat: MatchSeat = 'player') => applyMatchCommand(
      state, { type: 'select-target', seat, position }, cards, () => 0,
    );
    expect(select(played, origin)).toBe(played);
    expect(select(played, firstPosition, 'opponent')).toBe(played);
    const oneLeft = select(JSON.parse(JSON.stringify(played)), firstPosition);
    expect(oneLeft.pendingDestroy?.remaining).toBe(4);
    expect(getPendingDestroyPositions(oneLeft, cards)).toEqual([secondPosition]);
    expect(select(oneLeft, firstPosition)).toBe(oneLeft);
    const done = select(oneLeft, secondPosition);
    expect(done.pendingDestroy).toBeNull();
    expect(done.sides.opponent.discardPile).toEqual([first, second]);
    expect(done.board[0][0]?.power).toBe(5);
    expectOneZonePerCard(done);
  });

  it('destroys diagonal and orthogonal neighbours while preserving the source and distant cards', () => {
    const cards: CombatCatalog = { ...catalog, cards: { ...catalog.cards, cinder: {
      ...catalog.cards.cinder, cast: { type: 'destroy', selection: 'all', filter: { adjacent: true }, powerPerDestroyed: 1 },
    } } };
    const initial = createSharedMatch(entries, cards, () => 0.99);
    const [cardId, friendly, far] = initial.sides.player.hand;
    const [enemy] = initial.sides.opponent.hand;
    const match = withBoard(initial, [
      { row: 0, column: 1, cardId: friendly, power: 10, shield: 1 },
      { row: 1, column: 1, cardId: enemy, power: 1, shield: 2 },
      { row: 0, column: 2, cardId: far, power: 3, shield: 0 },
    ]);
    const done = placeMatchCard(match, { seat: 'player', cardId, position: origin }, cards);
    expect(done.board[0][0]).toEqual({ cardId, power: 5, shield: 0 });
    expect(done.board[0][2]?.cardId).toBe(far);
    expect(done.sides.player.discardPile).toEqual([friendly]);
    expect(done.sides.opponent.discardPile).toEqual([enemy]);
    expectOneZonePerCard(done);
  });

  it('uses injected randomness for Destroy and resolves cleanly when no eligible card exists', () => {
    const cards: CombatCatalog = { ...catalog, cards: { ...catalog.cards, cinder: {
      ...catalog.cards.cinder, cast: { type: 'destroy', selection: 'random', count: 1, filter: { owner: 'enemy' } },
    } } };
    const initial = createSharedMatch(entries, cards, () => 0.99);
    const [cardId] = initial.sides.player.hand;
    const [first, second] = initial.sides.opponent.hand;
    const play = { seat: 'player', cardId, position: origin } as const;
    const noTarget = placeMatchCard(initial, play, cards, () => { throw new Error('Random called without candidates'); });
    expect(noTarget.pendingDestroy).toBeNull();
    expect(noTarget.combatLog.at(-1)?.events).toContainEqual(expect.objectContaining({ type: 'no-destroy-targets', cardId }));
    const match = withBoard(initial, [
      { row: 0, column: 1, cardId: first, power: 1, shield: 2 },
      { row: 1, column: 1, cardId: second, power: 1, shield: 2 },
    ]);
    expect(placeMatchCard(match, play, cards, () => 0).sides.opponent.discardPile).toEqual([first]);
    expect(placeMatchCard(match, play, cards, () => 0.99).sides.opponent.discardPile).toEqual([second]);
  });

  it('applies a direct Power change to the card after placing it', () => {
    const cards: CombatCatalog = { ...catalog, cards: { ...catalog.cards, cinder: {
      ...catalog.cards.cinder, cast: { type: 'gain-power', amount: 2 },
    } } };
    const match = createSharedMatch(entries, cards, () => 0.99);
    const [cardId] = match.sides.player.hand;
    const placed = placeMatchCard(match, { seat: 'player', cardId, position: origin }, cards);
    expect(getBoardPower(placed, 'player')).toBe(5);
    expect(placed.combatLog.at(-1)?.events).toContainEqual(expect.objectContaining({ type: 'power-changed', cardId, amount: 2, power: 5 }));
  });
});

describe('shared combat shield damage and log', () => {
  it.each([
    { power: 4, damage: 0, lastShield: 1, removed: 1 },
    { power: 6, damage: 1, lastShield: 0, removed: 2 },
  ])('allocates $power damage in board order before hitting health', ({ power, damage, lastShield, removed }) => {
    const initial = createSharedMatch(entries, catalog, () => 0.99);
    const attackerPosition = { row: 0, column: 1 };
    const [attacker] = initial.sides.player.hand;
    const playerPlaced = placeMatchCard(initial, { seat: 'player', cardId: attacker, position: attackerPosition }, catalog);
    let opponentTurn = endTurn(playerPlaced);
    const [first, last] = opponentTurn.sides.opponent.hand;
    const firstPosition = { row: 0, column: 0 };
    const lastPosition = { row: 1, column: 0 };
    opponentTurn = placeMatchCard(opponentTurn, { seat: 'opponent', cardId: first, position: firstPosition }, catalog);
    opponentTurn = placeMatchCard(opponentTurn, { seat: 'opponent', cardId: last, position: lastPosition }, catalog);
    const next = endTurn(opponentTurn);
    const board = next.board.map((row) => [...row]);
    board[0][1] = { cardId: attacker, power, shield: 7 };
    board[1][0] = { ...board[1][0]!, shield: 3 };

    const attacked = endTurn({ ...next, board });
    expect(attacked.sides.opponent.health).toBe(initial.sides.opponent.health - damage);
    expect(attacked.board[0][0]).toBeNull();
    expect(attacked.board[0][1]).toEqual({ cardId: attacker, power, shield: 7 });
    expect(attacked.board[1][0]).toEqual(lastShield ? { cardId: last, power: 1, shield: lastShield } : null);
    expect(attacked.sides.opponent.discardPile).toEqual([first, last].slice(0, removed));
    expect(board[0][0]?.shield).toBe(2);
    expect(board[1][0]?.shield).toBe(3);
    expectOneZonePerCard(attacked);
    expect(attacked.combatLog.at(-1)).toEqual({
      turn: 3, seat: 'player', action: 'end-turn', events: [
        { type: 'attack-committed', defender: 'opponent', power },
        { type: 'shield-absorbed', cardId: first, position: firstPosition, amount: 2, shieldLeft: 0 },
        { type: 'shield-absorbed', cardId: last, position: lastPosition, amount: 3 - lastShield, shieldLeft: lastShield },
        { type: 'card-removed', cardId: first, position: firstPosition, reason: 'shield-break' },
        ...(removed === 2 ? [{ type: 'card-removed', cardId: last, position: lastPosition, reason: 'shield-break' }] : []),
        ...(damage ? [{ type: 'health-damaged', defender: 'opponent', amount: damage, healthLeft: 9 }] : []),
      ].map((event) => expect.objectContaining(event)),
    });
  });
});

describe('passives and Overload', () => {
  const end = (match: SharedMatch, cards: CombatCatalog) => applyMatchCommand(
    match, { type: 'end-turn', seat: match.activeSeat }, cards, () => 0,
  );

  it('skips a later removed Passive, commits the remaining Power, and resolves the incoming start Passive', () => {
    const cards: CombatCatalog = { ...catalog, cards: {
      ...catalog.cards,
      cinder: { ...catalog.cards.cinder, passive: { trigger: 'end-turn', effect: {
        type: 'destroy', selection: 'all', filter: { owner: 'friendly', adjacent: true },
      } } },
      sprout: { ...catalog.cards.sprout, passive: { trigger: 'end-turn', effect: { type: 'gain-power', amount: 5 } } },
      rimeguard: { ...catalog.cards.rimeguard, passive: { trigger: 'start-turn', effect: { type: 'gain-power', amount: 2 } } },
    } };
    const initial = createSharedMatch(entries, cards, () => 0.99, { skipOpeningAttack: false });
    const [source] = initial.sides.player.hand;
    const removed = initial.sides.player.drawPile.find((id) => initial.cards[id].definitionId === 'sprout')!;
    const [incoming] = initial.sides.opponent.hand;
    const match = withBoard(initial, [
      { row: 0, column: 0, cardId: source, power: 3, shield: 0 },
      { row: 0, column: 1, cardId: removed, power: 2, shield: 0 },
      { row: 2, column: 0, cardId: incoming, power: 1, shield: 0 },
    ]);

    const next = end(match, cards);
    expect(next.sides.opponent.health).toBe(7);
    expect(next.sides.opponent.hand).toHaveLength(2);
    expect(next.board[2][0]?.power).toBe(3);
    const events = next.combatLog.flatMap(({ events }) => events);
    expect(events.filter((event) => event.type === 'effect-triggered').map(({ cardId }) => cardId)).toEqual([source, incoming]);
    expect(events.map(({ type }) => type)).toEqual([
      'effect-triggered', 'card-removed', 'attack-committed', 'health-damaged', 'effect-triggered', 'power-changed',
    ]);
    expect(next.combatLog.at(-1)).toMatchObject({ action: 'start-turn', seat: 'opponent', turn: 2 });
  });

  it('removes a batch before resolving Overloads in A, C, B order with linked causes', () => {
    const cards: CombatCatalog = { ...catalog, cards: {
      ...catalog.cards,
      cinder: { ...catalog.cards.cinder, cast: { type: 'destroy', selection: 'all', filter: { adjacent: true } } },
      rimeguard: { ...catalog.cards.rimeguard, passive: { trigger: 'overload', effect: {
        type: 'destroy', selection: 'random', count: 1, filter: { minPower: { value: 4, inclusive: true } },
      } } },
      sprout: { ...catalog.cards.sprout, passive: { trigger: 'overload', effect: {
        type: 'grant-shield', amount: 1, target: 'lowest-shield-friendly',
      } } },
    } };
    const initial = createSharedMatch(entries, cards, () => 0.99);
    const [source] = initial.sides.player.hand;
    const [a, b] = initial.sides.opponent.hand;
    const c = initial.sides.player.drawPile.find((id) => initial.cards[id].definitionId === 'sprout')!;
    const match = withBoard(initial, [
      { row: 0, column: 0, cardId: a, power: 4, shield: 0 },
      { row: 0, column: 1, cardId: b, power: 4, shield: 0 },
      { row: 0, column: 3, cardId: c, power: 5, shield: 0 },
    ]);
    const resolved = placeMatchCard(match, { seat: 'player', cardId: source, position: { row: 1, column: 1 } }, cards, () => 0);
    const events = resolved.combatLog.at(-1)!.events;
    const [cast, firstOverload, nestedOverload, lastOverload] = events.filter((event) => event.type === 'effect-triggered');
    const [removeA, removeB, removeC] = events.filter((event) => event.type === 'card-removed');

    expect([firstOverload.cardId, nestedOverload.cardId, lastOverload.cardId]).toEqual([a, c, b]);
    expect([removeA.cardId, removeB.cardId, removeC.cardId]).toEqual([a, b, c]);
    expect(events.indexOf(removeB)).toBeLessThan(events.indexOf(firstOverload));
    expect([removeA.parentEventId, removeB.parentEventId]).toEqual([cast.id, cast.id]);
    expect(firstOverload.parentEventId).toBe(removeA.id);
    expect(removeC.parentEventId).toBe(firstOverload.id);
    expect(nestedOverload.parentEventId).toBe(removeC.id);
    expect(lastOverload.parentEventId).toBe(removeB.id);
    expect(events.at(-1)).toMatchObject({ type: 'no-destroy-targets', cardId: b, parentEventId: lastOverload.id });
    expect(resolved.board[1][1]?.shield).toBe(1);
    expectOneZonePerCard(resolved);
  });

  it('lets a consumed card destroy its replacement before that card can Cast', () => {
    const cards: CombatCatalog = { ...catalog, cards: {
      ...catalog.cards,
      cinder: { ...catalog.cards.cinder, consume: { owner: 'enemy' }, cast: { type: 'gain-power', amount: 10 } },
      rimeguard: { ...catalog.cards.rimeguard, passive: {
        trigger: 'overload', effect: { type: 'destroy', selection: 'all', filter: { owner: 'enemy' } },
      } },
    } };
    const initial = createSharedMatch(entries, cards, () => 0.99);
    const [source] = initial.sides.player.hand;
    const [target] = initial.sides.opponent.hand;
    const position = { row: 0, column: 0 };
    const match = withBoard(initial, [{ ...position, cardId: target, power: 5, shield: 2 }]);
    const resolved = placeMatchCard(match, { seat: 'player', cardId: source, position }, cards);
    const events = resolved.combatLog.at(-1)!.events;

    expect(resolved.board[0][0]).toBeNull();
    expect(resolved.sides.player.discardPile).toEqual([source]);
    expect(resolved.sides.opponent.discardPile).toEqual([target]);
    expect(events.filter((event) => event.type === 'effect-triggered')).toEqual([
      expect.objectContaining({ trigger: 'overload', cardId: target }),
    ]);
    expect(events.find((event) => event.type === 'card-removed' && event.cardId === source)).toMatchObject({ power: 8 });
    expectOneZonePerCard(resolved);
  });

  it('finishes a manual Destroy if an Overload removes the caster mid-selection', () => {
    const cards: CombatCatalog = { ...catalog, cards: {
      ...catalog.cards,
      cinder: { ...catalog.cards.cinder, cast: { type: 'destroy', selection: 'manual', count: 2, filter: { owner: 'enemy' }, powerPerDestroyed: 1 } },
      rimeguard: { ...catalog.cards.rimeguard, passive: {
        trigger: 'overload', effect: { type: 'destroy', selection: 'all', filter: { owner: 'enemy' } },
      } },
    } };
    const initial = createSharedMatch(entries, cards, () => 0.99);
    const [source] = initial.sides.player.hand;
    const [first, second] = initial.sides.opponent.hand;
    const match = withBoard(initial, [
      { row: 0, column: 1, cardId: first, power: 1, shield: 2 },
      { row: 0, column: 2, cardId: second, power: 1, shield: 2 },
    ]);
    const played = placeMatchCard(match, { seat: 'player', cardId: source, position: { row: 0, column: 0 } }, cards);
    const select = (state: SharedMatch, column: number) => applyMatchCommand(state, {
      type: 'select-target', seat: 'player', position: { row: 0, column },
    }, cards, () => 0);
    const oneLeft = select(played, 1);
    expect(oneLeft.board[0][0]).toBeNull();
    expect(oneLeft.pendingDestroy?.remaining).toBe(1);
    const finished = select(JSON.parse(JSON.stringify(oneLeft)), 2);
    expect(finished.pendingDestroy).toBeNull();
    expect(finished.sides.opponent.discardPile).toEqual([first, second]);
    expect(finished.combatLog.at(-1)?.events[0].parentEventId).toBe(played.pendingDestroy?.parentEventId);
    expect(finished.combatLog.at(-1)?.events.some((event) => event.type === 'power-changed')).toBe(false);
  });

  it('logs both shield breaks and HP spillover before Overload and uses granted Shield on the next hit', () => {
    const cards: CombatCatalog = { ...catalog, cards: {
      ...catalog.cards, rimeguard: { ...catalog.cards.rimeguard, passive: { trigger: 'overload', effect: {
        type: 'grant-shield', amount: 1, target: 'lowest-shield-friendly',
      } } },
    } };
    const initial = createSharedMatch(entries, cards, () => 0.99, { skipOpeningAttack: false });
    const [source] = initial.sides.player.hand;
    const [a, b] = initial.sides.opponent.hand;
    const surviving = initial.sides.opponent.drawPile.find((id) => initial.cards[id].definitionId === 'void-shard')!;
    const match = withBoard(initial, [
      { row: 0, column: 0, cardId: a, power: 1, shield: 2 },
      { row: 0, column: 1, cardId: b, power: 1, shield: 3 },
      { row: 1, column: 1, cardId: source, power: 6, shield: 0 },
      { row: 2, column: 2, cardId: surviving, power: 2, shield: 0 },
    ]);
    const afterFirst = end(match, cards);
    expect(afterFirst.sides.opponent.health).toBe(9);
    expect(afterFirst.board[2][2]?.shield).toBe(2);
    expect(afterFirst.combatLog.at(-1)?.events.map(({ type }) => type)).toEqual([
      'attack-committed', 'shield-absorbed', 'shield-absorbed', 'card-removed', 'card-removed', 'health-damaged',
      'effect-triggered', 'shield-granted', 'effect-triggered', 'shield-granted',
    ]);
    const afterSecond = end(end(afterFirst, cards), cards);
    expect(afterSecond.sides.opponent.health).toBe(5);
    expect(afterSecond.sides.opponent.discardPile).toEqual([a, b, surviving]);
    expectOneZonePerCard(afterSecond);
  });
});
