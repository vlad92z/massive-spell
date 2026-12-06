import { describe, expect, it } from 'vitest';
import type { CharacterRoster, MatchEntry, MatchSeat, SharedMatch } from '../types/sharedCombat';
import { createCombatPreviewStore, PREVIEW_COMBAT_CATALOG } from '../state/stores/combatPreviewStore';
import { applyMatchCommand, createSharedMatch, getBoardPower, getLegalPlacementPositions, placeMatchCard } from './sharedCombat';

const catalog = PREVIEW_COMBAT_CATALOG;
const seats: readonly MatchSeat[] = ['player', 'opponent'];
const roster: CharacterRoster = {
  name: 'Test character',
  maxHealth: 10,
  disciplines: Object.values(catalog.cards).map((definition) => ({
    disciplineId: definition.disciplineId,
    cards: Array.from({ length: 5 }, (_, index) => ({ id: `${definition.id}-${index}`, definitionId: definition.id })),
  })),
};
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
    expect(getLegalPlacementPositions(match, 'opponent', cardId)).toHaveLength(15);

    const placed = placeMatchCard(match, { seat: 'opponent', cardId, position }, shieldCatalog);

    expect(placed.board[2][4]).toEqual({ cardId, power: 1, shield: 2 });
    expect(placed.sides.opponent.hand).not.toContain(cardId);
    expect(placed.sides.opponent.drawPile).toEqual(match.sides.opponent.drawPile);
    expect(getBoardPower(placed, 'opponent')).toBe(1);
    expect(getBoardPower(placed, 'player')).toBe(0);
    expect(getLegalPlacementPositions(placed, 'opponent', placed.sides.opponent.hand[0])).toHaveLength(14);
    expect(getLegalPlacementPositions(placed, 'opponent', cardId)).toEqual([]);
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
        const [position] = getLegalPlacementPositions(store.getState().match, 'player', cardId);
        dispatch({ type: 'place-card', seat: 'player', cardId, position });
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
    expect(getLegalPlacementPositions(match, 'player', match.sides.player.hand[0])).toEqual([]);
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
    expect(getLegalPlacementPositions(result, 'player', result.sides.player.hand[0])).toEqual([]);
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
      ],
    });
  });
});
