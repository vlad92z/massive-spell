import { describe, expect, it } from 'vitest';
import type { CharacterRoster, CombatCatalog, MatchEntry, MatchSeat, PlaceCardCommand, PlacedCard, SharedMatch } from '../types/sharedCombat';
import { createCombatPreviewStore } from '../state/stores/combatPreviewStore';
import { applyMatchCommand, createSharedMatch, getBoardPower, getBoardShield, getLegalPlacementPositions, placeMatchCard as applyPlacement } from './sharedCombat';
import { SHARED_COMBAT_CATALOG } from './sharedCombatCatalog';
import { createEffectTestRoster, EFFECT_TEST_CATALOG, BASE_EFFECT_TEST_CATALOG } from './sharedCombatEffects.fixture';
import { getPendingTargetPositions } from './sharedCombatEffects';

const catalog = BASE_EFFECT_TEST_CATALOG;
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
    expect(match.rules).toMatchObject({ roundLimit: 40, firstTurnFocus: 3, skipOpeningAttack: false, handLimit: 6 });
    for (const seat of seats) {
      const { hand, drawPile, discardPile, health, maxHealth, focus } = match.sides[seat];
      expect(hand).toHaveLength(5);
      expect(drawPile).toHaveLength(10);
      expect(discardPile).toEqual([]);
      expect(health).toBe(maxHealth);
      expect(focus).toBe(seat === match.rules.firstSeat ? 3 : 6);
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
    const match = createSharedMatch(entries, catalog, () => 0.99, { rows: 3, columns: 5, firstSeat: 'opponent' });
    const [cardId] = match.sides.opponent.hand;
    const position = { row: 2, column: 4 };
    expect(match.board.map((row) => row.length)).toEqual([5, 5, 5]);
    expect(match.sides.opponent.focus).toBe(3);
    expect(match.sides.player.focus).toBe(6);
    expect(getLegalPlacementPositions(match, 'opponent', cardId, catalog)).toHaveLength(15);

    const placed = placeMatchCard(match, { seat: 'opponent', cardId, position }, catalog);

    expect(placed.board[2][4]).toEqual({ cardId, power: 4, shield: 8 });
    expect(getBoardShield(placed, 'opponent')).toBe(8);
    expect(placed.sides.opponent.hand).not.toContain(cardId);
    expect(placed.sides.opponent.drawPile).toEqual(match.sides.opponent.drawPile);
    expect(getBoardPower(placed, 'opponent')).toBe(4);
    expect(getBoardPower(placed, 'player')).toBe(0);
    expect(getLegalPlacementPositions(placed, 'opponent', placed.sides.opponent.hand[0], catalog)).toEqual([]);
    expect(getLegalPlacementPositions(placed, 'opponent', cardId, catalog)).toEqual([]);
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

function drawCard(match: SharedMatch, seat = match.activeSeat, random = () => 0.99) {
  return applyMatchCommand(match, { type: 'draw-card', seat }, catalog, random);
}

describe('plain match turns', () => {
  it('plays a complete match from the preview store with legal opponent turns', () => {
    const store = createCombatPreviewStore();
    const { dispatch, match: initial } = store.getState();
    expect(initial.sides.player.hand).toHaveLength(5);
    expect(initial.sides.opponent.hand).toHaveLength(5);
    expect(applyMatchCommand(initial, { type: 'end-turn', seat: 'opponent' }, SHARED_COMBAT_CATALOG, () => 0.99)).toBe(initial);

    function playAllPlayerCards() {
      for (const cardId of store.getState().match.sides.player.hand) {
        const [position] = getLegalPlacementPositions(store.getState().match, 'player', cardId, SHARED_COMBAT_CATALOG);
        if (position) dispatch({ type: 'place-card', seat: 'player', cardId, position });
        while (store.getState().match.pendingTarget) {
          const [target] = getPendingTargetPositions(store.getState().match, SHARED_COMBAT_CATALOG);
          dispatch({ type: 'select-target', seat: 'player', position: target });
        }
      }
    }

    playAllPlayerCards();
    expect(getBoardPower(store.getState().match, 'player')).toBe(5);
    expect(store.getState().match.sides.player.focus).toBe(0);
    dispatch({ type: 'end-turn', seat: 'player' });
    const secondRound = store.getState().match;
    expect(secondRound.completedTurns).toBe(2);
    expect(secondRound.sides.opponent.health).toBe(initial.sides.opponent.health - 5);
    const attack = Math.max(0, getBoardPower(secondRound, 'opponent') - getBoardShield(secondRound, 'player'));
    expect(attack).toBeGreaterThan(0);
    expect(secondRound.sides.player.health).toBe(initial.sides.player.health - attack);
    expect(secondRound.sides.player.hand).toHaveLength(4);
    expect(secondRound.sides.player.focus).toBe(6);
    expectOneZonePerCard(secondRound);

    for (let round = 1; round < secondRound.rules.roundLimit && !store.getState().match.result; round += 1) {
      playAllPlayerCards();
      dispatch({ type: 'end-turn', seat: 'player' });
    }
    const finished = store.getState().match;
    expect(finished.result).not.toBeNull();
    if (finished.result?.reason === 'health') {
      const loser = finished.result.winner === 'player' ? 'opponent' : 'player';
      expect(finished.sides[loser].health).toBe(0);
    } else {
      expect(finished.completedTurns).toBe(finished.rules.roundLimit * 2);
    }
    dispatch({ type: 'end-turn', seat: 'player' });
    expect(store.getState().match).toBe(finished);
    expectOneZonePerCard(finished);
  });

  it('keeps the sixth card and discards the seventh without changing the kept hand', () => {
    const initial = createSharedMatch(entries, catalog, () => 0.99);
    expect(drawCard(initial, 'opponent')).toBe(initial);
    let match = drawCard(initial);
    const fullHand = match.sides.player.hand;
    const [overflow] = match.sides.player.drawPile;
    expect(fullHand).toHaveLength(6);
    expect(match.sides.player.discardPile).toEqual([]);

    match = drawCard(match);
    expect(match.sides.player.hand).toEqual(fullHand);
    expect(match.sides.player.discardPile).toEqual([overflow]);
    expect(match.sides.player.focus).toBe(1);
    expect(match.combatLog.at(-1)).toMatchObject({ action: 'draw-card', events: [{ type: 'cards-drawn', amount: 1, overflow: 1 }] });
    expect(JSON.stringify(match.combatLog)).not.toContain(overflow);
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

    const active = endTurn(waiting, 'opponent', () => 0);
    expect(active.sides.player.hand).toEqual(player.hand);
    const next = drawCard(active, 'player', () => 0);
    expect(next.sides.player.hand).toEqual([...player.hand, discardPile[1]]);
    expect(next.sides.player.drawPile).toHaveLength(discardPile.length - 1);
    expect(next.sides.player.discardPile).toEqual([]);
    expect(next.board[0][0]?.cardId).toBe(cardId);
    expectOneZonePerCard(next);
  });

  it('rejects a paid Draw without available cards or Focus', () => {
    const match = createSharedMatch(entries, catalog, () => 0.99);
    const player = match.sides.player;
    const noFocus = { ...match, sides: { ...match.sides, player: { ...player, focus: 0 } } };
    const emptyPiles = withBoard(match, player.drawPile.map((cardId, index) => ({
      row: Math.floor(index / 4), column: index % 4, cardId, power: 1,
    })));
    expect(drawCard(noFocus)).toBe(noFocus);
    expect(drawCard(emptyPiles)).toBe(emptyPiles);
    expectOneZonePerCard(emptyPiles);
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

function withBoard(match: SharedMatch, cells: readonly ({ row: number; column: number } & Omit<PlacedCard, 'shield'> & { shield?: number })[]): SharedMatch {
  const board = match.board.map((row) => [...row]);
  const placedIds = new Set(cells.map(({ cardId }) => cardId));
  for (const { row, column, shield = 0, ...card } of cells) board[row][column] = { ...card, shield };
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

  it('consumes the only legal target on a full board and inherits its Shield', () => {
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
      { row: 0, column: 1, cardId: tooStrong, power: 6 },
      { row: 1, column: 0, cardId: enemy, power: 5 },
      { row: 1, column: 1, cardId: otherDiscipline, power: 5 },
    ]);
    expect(getLegalPlacementPositions(match, 'player', cardId, cards)).toEqual([origin]);
    const consumed = placeMatchCard(match, { seat: 'player', cardId, position: origin }, cards);
    expect(consumed.board[0][0]).toEqual({ cardId, power: 7, shield: 4 });
    expect(getBoardShield(consumed, 'player')).toBe(4);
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
      { ...firstPosition, cardId: first, power: 1 },
      { ...secondPosition, cardId: second, power: 1 },
    ]);
    const played = placeMatchCard(match, { seat: 'player', cardId, position: origin }, cards);
    expect(played.pendingTarget).toMatchObject({ kind: 'destroy', remaining: 5 });
    expect(getPendingTargetPositions(played, cards)).toEqual([firstPosition, secondPosition]);
    expect(endTurn(played)).toBe(played);
    expect(placeMatchCard(played, { seat: 'player', cardId: other, position: { row: 3, column: 3 } }, cards)).toBe(played);
    const select = (state: SharedMatch, position: typeof origin, seat: MatchSeat = 'player') => applyMatchCommand(
      state, { type: 'select-target', seat, position }, cards, () => 0,
    );
    expect(select(played, origin)).toBe(played);
    expect(select(played, firstPosition, 'opponent')).toBe(played);
    const oneLeft = select(JSON.parse(JSON.stringify(played)), firstPosition);
    expect(oneLeft.pendingTarget).toMatchObject({ kind: 'destroy', remaining: 4 });
    expect(getPendingTargetPositions(oneLeft, cards)).toEqual([secondPosition]);
    expect(select(oneLeft, firstPosition)).toBe(oneLeft);
    const done = select(oneLeft, secondPosition);
    expect(done.pendingTarget).toBeNull();
    expect(done.sides.opponent.discardPile).toEqual([first, second]);
    expect(done.board[0][0]?.power).toBe(6);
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
      { row: 0, column: 1, cardId: friendly, power: 10 },
      { row: 1, column: 1, cardId: enemy, power: 1 },
      { row: 0, column: 2, cardId: far, power: 3 },
    ]);
    const done = placeMatchCard(match, { seat: 'player', cardId, position: origin }, cards);
    expect(done.board[0][0]).toEqual({ cardId, power: 6, shield: 0 });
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
    expect(noTarget.pendingTarget).toBeNull();
    expect(noTarget.combatLog.at(-1)?.events).toContainEqual(expect.objectContaining({ type: 'no-destroy-targets', cardId }));
    const match = withBoard(initial, [
      { row: 0, column: 1, cardId: first, power: 1 },
      { row: 1, column: 1, cardId: second, power: 1 },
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
    expect(getBoardPower(placed, 'player')).toBe(6);
    expect(placed.combatLog.at(-1)?.events).toContainEqual(expect.objectContaining({ type: 'power-changed', cardId, amount: 2, power: 6 }));
  });
});

describe('shared combat shield damage and log', () => {
  it.each([
    { power: 4, damage: 0 },
    { power: 6, damage: 1 },
  ])('blocks attack damage every turn and preserves rune Shield at $power Power', ({ power, damage }) => {
    const initial = createSharedMatch(entries, catalog, () => 0.99);
    const [attacker] = initial.sides.player.hand;
    const [first, last] = initial.sides.opponent.hand;
    const next = withBoard(endTurn(endTurn(initial)), [
      { row: 0, column: 1, cardId: attacker, power, shield: 7 },
      { row: 0, column: 0, cardId: first, power: 1, shield: 2 },
      { row: 1, column: 0, cardId: last, power: 1, shield: 3 },
    ]);
    const attacked = endTurn(next);
    expect(attacked.sides.opponent.health).toBe(initial.sides.opponent.health - damage);
    expect(getBoardShield(attacked, 'opponent')).toBe(5);
    expect(getBoardShield(attacked, 'player')).toBe(7);
    expect(attacked.board).toBe(next.board);
    expect(attacked.sides.opponent.discardPile).toEqual([]);
    const attackedAgain = endTurn(endTurn(attacked));
    expect(attackedAgain.sides.opponent.health).toBe(initial.sides.opponent.health - damage * 2);
    expectOneZonePerCard(attacked);
    expect(attacked.combatLog.at(-1)).toEqual({
      turn: 3, seat: 'player', action: 'end-turn', events: [
        { type: 'attack-committed', defender: 'opponent', power },
        { type: 'shield-blocked', defender: 'opponent', amount: Math.min(power, 5) },
        ...(damage ? [{ type: 'health-damaged', defender: 'opponent', amount: damage, healthLeft: 9 }] : []),
      ].map((event) => expect.objectContaining(event)),
    });
  });
});

describe('passives and Overload', () => {
  const end = (match: SharedMatch, cards: CombatCatalog) => applyMatchCommand(
    match, { type: 'end-turn', seat: match.activeSeat }, cards, () => 0,
  );

  it('resolves End and Start effects in board order for their respective seats', () => {
    const cards: CombatCatalog = { ...catalog, cards: {
      ...catalog.cards,
      cinder: { ...catalog.cards.cinder, passive: { trigger: 'end-turn', effect: { type: 'gain-power', amount: 1 } } },
      rimeguard: { ...catalog.cards.rimeguard, passive: { trigger: 'start-turn', effect: { type: 'gain-power', amount: 1 } } },
    } };
    const initial = createSharedMatch(entries, cards, () => 0.99, { skipOpeningAttack: true });
    const [playerFirst, playerSecond, playerThird] = initial.sides.player.hand;
    const [opponentFirst, opponentSecond, opponentThird] = initial.sides.opponent.hand;
    const match = withBoard(initial, [
      { row: 3, column: 0, cardId: playerFirst, power: 1 },
      { row: 1, column: 2, cardId: playerSecond, power: 1 },
      { row: 1, column: 0, cardId: playerThird, power: 1 },
      { row: 3, column: 1, cardId: opponentFirst, power: 1 },
      { row: 0, column: 3, cardId: opponentSecond, power: 1 },
      { row: 0, column: 1, cardId: opponentThird, power: 1 },
    ]);
    const next = end(match, cards);
    const triggers = next.combatLog.flatMap(({ events }) => events.filter((event) => event.type === 'effect-triggered'));
    expect(triggers.map(({ cardId, trigger }) => [cardId, trigger])).toEqual([
      [playerThird, 'end-turn'], [playerSecond, 'end-turn'], [playerFirst, 'end-turn'],
      [opponentThird, 'start-turn'], [opponentSecond, 'start-turn'], [opponentFirst, 'start-turn'],
    ]);
  });

  it('resolves simultaneous Overloads in board order even when random removals go in reverse', () => {
    const cards: CombatCatalog = { ...catalog, cards: {
      ...catalog.cards,
      cinder: { ...catalog.cards.cinder, cast: { type: 'destroy', selection: 'random', count: 3, filter: { owner: 'enemy' } } },
      rimeguard: { ...catalog.cards.rimeguard, passive: { trigger: 'overload', effect: { type: 'change-focus', amount: 1, target: 'self' } } },
    } };
    const initial = createSharedMatch(entries, cards, () => 0.99);
    const [source] = initial.sides.player.hand;
    const [bottom, right, left] = initial.sides.opponent.hand;
    const match = withBoard(initial, [
      { row: 2, column: 0, cardId: bottom, power: 1 },
      { row: 0, column: 2, cardId: right, power: 1 },
      { row: 0, column: 0, cardId: left, power: 1 },
    ]);
    const next = placeMatchCard(match, { seat: 'player', cardId: source, position: { row: 1, column: 1 } }, cards);
    const { events } = next.combatLog.at(-1)!;
    const removals = events.filter((event) => event.type === 'card-removed');
    const overloads = events.filter((event) => event.type === 'effect-triggered').filter((event) => event.trigger === 'overload');
    expect(removals.map(({ cardId }) => cardId)).toEqual([bottom, right, left]);
    expect(overloads.map((event) => [event.cardId, event.parentEventId])).toEqual([
      [left, removals[2].id], [right, removals[1].id], [bottom, removals[0].id],
    ]);
  });

  it('resets the outgoing Focus and leaves Overload dormant when an attack exceeds rune Shield', () => {
    const cards: CombatCatalog = { ...catalog, cards: {
      ...catalog.cards,
      cinder: { ...catalog.cards.cinder, passive: { trigger: 'end-turn', effect: {
        type: 'change-focus', amount: -7, target: 'opponent',
      } } },
      rimeguard: { ...catalog.cards.rimeguard, passive: { trigger: 'overload', effect: {
        type: 'change-focus', amount: 2, target: 'both',
      } } },
      'void-shard': { ...catalog.cards['void-shard'], passive: { trigger: 'start-turn', effect: {
        type: 'change-focus', amount: 1, target: 'self',
      } } },
    } };
    const initial = createSharedMatch(entries, cards, () => 0.99, { skipOpeningAttack: false });
    const [source] = initial.sides.player.hand;
    const [shield] = initial.sides.opponent.hand;
    const start = initial.sides.opponent.drawPile.find((id) => initial.cards[id].definitionId === 'void-shard')!;
    const match = withBoard(initial, [
      { row: 0, column: 0, cardId: source, power: 3 },
      { row: 0, column: 1, cardId: shield, power: 1, shield: 2 },
      { row: 0, column: 2, cardId: start, power: 2 },
    ]);

    const next = end({ ...match, sides: { ...match.sides,
      player: { ...match.sides.player, focus: 1 },
    } }, cards);
    expect(next.sides.player.focus).toBe(6);
    expect(next.sides.opponent.focus).toBe(1);
    expect(getBoardShield(next, 'opponent')).toBe(2);
    expect(next.board[0][1]?.cardId).toBe(shield);
    expect(next.combatLog.flatMap(({ events }) => events.filter((event) => event.type === 'focus-changed'))).toEqual([
      expect.objectContaining({ seat: 'opponent', amount: -6, focus: 0 }),
      expect.objectContaining({ seat: 'opponent', amount: 1, focus: 1 }),
    ]);
  });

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
      { row: 0, column: 0, cardId: source, power: 3 },
      { row: 0, column: 1, cardId: removed, power: 2 },
      { row: 2, column: 0, cardId: incoming, power: 1 },
    ]);

    const next = end(match, cards);
    expect(next.sides.opponent.health).toBe(7);
    expect(next.sides.opponent.hand).toEqual(match.sides.opponent.hand);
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
      cinder: { ...catalog.cards.cinder, power: 3, cast: { type: 'destroy', selection: 'all', filter: { adjacent: true } } },
      rimeguard: { ...catalog.cards.rimeguard, passive: { trigger: 'overload', effect: {
        type: 'destroy', selection: 'random', count: 1, filter: { minPower: { value: 4, inclusive: true } },
      } } },
      sprout: { ...catalog.cards.sprout, passive: { trigger: 'overload', effect: {
        type: 'grant-shield', amount: 1,
      } } },
    } };
    const initial = createSharedMatch(entries, cards, () => 0.99);
    const [source] = initial.sides.player.hand;
    const [a, b] = initial.sides.opponent.hand;
    const c = initial.sides.player.drawPile.find((id) => initial.cards[id].definitionId === 'sprout')!;
    const match = withBoard(initial, [
      { row: 0, column: 0, cardId: a, power: 4 },
      { row: 0, column: 1, cardId: b, power: 4 },
      { row: 0, column: 3, cardId: c, power: 5 },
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
    expect(getBoardShield(resolved, 'player')).toBe(0);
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
    const match = withBoard(initial, [{ ...position, cardId: target, power: 5 }]);
    const resolved = placeMatchCard(match, { seat: 'player', cardId: source, position }, cards);
    const events = resolved.combatLog.at(-1)!.events;

    expect(resolved.board[0][0]).toBeNull();
    expect(resolved.sides.player.discardPile).toEqual([source]);
    expect(resolved.sides.opponent.discardPile).toEqual([target]);
    expect(events.filter((event) => event.type === 'effect-triggered')).toEqual([
      expect.objectContaining({ trigger: 'overload', cardId: target }),
    ]);
    expect(events.find((event) => event.type === 'card-removed' && event.cardId === source)).toMatchObject({ power: 9 });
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
      { row: 0, column: 1, cardId: first, power: 1 },
      { row: 0, column: 2, cardId: second, power: 1 },
    ]);
    const played = placeMatchCard(match, { seat: 'player', cardId: source, position: { row: 0, column: 0 } }, cards);
    const select = (state: SharedMatch, column: number) => applyMatchCommand(state, {
      type: 'select-target', seat: 'player', position: { row: 0, column },
    }, cards, () => 0);
    const oneLeft = select(played, 1);
    expect(oneLeft.board[0][0]).toBeNull();
    expect(oneLeft.pendingTarget).toMatchObject({ kind: 'destroy', remaining: 1 });
    const finished = select(JSON.parse(JSON.stringify(oneLeft)), 2);
    expect(finished.pendingTarget).toBeNull();
    expect(finished.sides.opponent.discardPile).toEqual([first, second]);
    expect(finished.combatLog.at(-1)?.events[0].parentEventId).toBe(played.pendingTarget?.parentEventId);
    expect(finished.combatLog.at(-1)?.events.some((event) => event.type === 'power-changed')).toBe(false);
  });

  it('removes the Shield of a destroyed rune before the next attack', () => {
    const cards: CombatCatalog = { ...catalog, cards: {
      ...catalog.cards,
      cinder: { ...catalog.cards.cinder, power: 6, cast: { type: 'destroy', selection: 'all', filter: { owner: 'enemy' } } },
      rimeguard: { ...catalog.cards.rimeguard, passive: { trigger: 'overload', effect: { type: 'grant-shield', amount: 1 } } },
    } };
    const initial = createSharedMatch(entries, cards, () => 0.99, { firstSeat: 'opponent' });
    const [guard] = initial.sides.opponent.hand;
    const [source] = initial.sides.player.hand;
    const defended = placeMatchCard(initial, { seat: 'opponent', cardId: guard, position: { row: 0, column: 0 } }, cards);
    const cast = placeMatchCard(end(defended, cards), { seat: 'player', cardId: source, position: { row: 1, column: 1 } }, cards);
    expect(getBoardShield(cast, 'opponent')).toBe(0);
    expect(cast.sides.opponent.discardPile).toEqual([guard]);
    expect(cast.board[0][0]).toBeNull();
    const attacked = end(cast, cards);
    expect(attacked.sides.opponent.health).toBe(4);
    expectOneZonePerCard(attacked);
  });
});

describe('shared combat effects on retired rune fixtures', () => {
  function starterMatch(player: readonly string[], opponent: readonly string[], overrides?: Parameters<typeof createEffectTestRoster>[2]) {
    function entry(name: string, picks: readonly string[]): MatchEntry {
      const roster = createEffectTestRoster(name, 10, overrides);
      const disciplines = [...roster.disciplines].sort((a, b) => Number(b.disciplineId === picks[0]) - Number(a.disciplineId === picks[0]));
      return { roster: { ...roster, disciplines }, draftedDisciplines: picks };
    }
    return createSharedMatch({ player: entry('Apprentice', player), opponent: entry('Opponent', opponent) }, EFFECT_TEST_CATALOG, () => 0.99, { openingHandSize: 6 });
  }

  const origin = { row: 0, column: 0 };
  const adjacent = { row: 1, column: 1 };
  const play = (match: SharedMatch, cardId: string, position = origin) => placeMatchCard(match, { seat: 'player', cardId, position }, EFFECT_TEST_CATALOG);
  const select = (match: SharedMatch, position: typeof origin) => applyMatchCommand(match, { type: 'select-target', seat: 'player', position }, catalog, () => 0.99);
  const cardInHand = (match: SharedMatch, definitionId: string) => match.sides.player.hand.find((id) => match.cards[id].definitionId === definitionId)!;

  it('seeds 30 unique instances across six Disciplines with the documented copy counts', () => {
    const starter = createEffectTestRoster('Apprentice', 10);
    expect(Object.keys(catalog.cards)).toHaveLength(18);
    expect(starter.disciplines).toHaveLength(6);
    expect(new Set(starter.disciplines.flatMap(({ cards }) => cards.map(({ id }) => id))).size).toBe(30);
    const definitions: CombatCatalog['cards'] = catalog.cards;
    for (const { disciplineId, cards } of starter.disciplines) {
      const counts = new Map<string, number>();
      for (const { definitionId } of cards) {
        const definition = definitions[definitionId];
        expect(definition.disciplineId).toBe(disciplineId);
        if (definition.shield === 0 && !definition.consume && !definition.cast && !definition.passive) {
          expect(definition.power, definition.name).toBe(4);
        }
        counts.set(definitionId, (counts.get(definitionId) ?? 0) + 1);
      }
      expect([...counts.values()].sort()).toEqual([1, 1, 3]);
      expect(cards.some(({ definitionId }) => definitions[definitionId].consume)).toBe(true);
    }
  });

  it('spends Focus before Wind Casts and carries the opponent’s Tailwind bonus into their turn', () => {
    const initial = starterMatch(['wind', 'fire', 'life'], ['frost', 'void', 'lightning']);
    const ready = endTurn(endTurn(initial));
    const cinder = cardInHand(ready, 'cinder');
    const match = withBoard({
      ...ready, sides: { ...ready.sides, player: { ...ready.sides.player, focus: 10 },
        opponent: { ...ready.sides.opponent, health: 20, maxHealth: 20 } },
    }, [{ ...origin, cardId: cinder, power: 4 }]);
    let result = match;
    for (let column = 1; column <= 3; column += 1) {
      result = play(result, cardInHand(result, 'gust'), { row: 0, column });
      expect(result.sides.player.focus).toBe(10 - 2 * column);
    }
    const tailwind = cardInHand(result, 'tailwind');
    result = play(result, tailwind);
    expect(result.board[0][0]).toEqual({ cardId: tailwind, power: 6, shield: 0 });
    expect(result.sides.player.focus).toBe(3);
    expect(result.sides.opponent).toEqual({ ...match.sides.opponent, focus: 8 });
    const opponentTurn = endTurn(result);
    expect(opponentTurn.sides.player.focus).toBe(6);
    expect(opponentTurn.sides.opponent.focus).toBe(8);
    expect(opponentTurn.sides.opponent.hand).toEqual(match.sides.opponent.hand);
    expectOneZonePerCard(result);
  });

  it.each([true, false])('Hollow Grasp discards from its owner’s hand and destroys itself before attacking, with another rune in hand: %s', (hasHand) => {
    const initial = starterMatch(['void', 'fire', 'life'], ['frost', 'wind', 'lightning']);
    const target = initial.sides.opponent.hand[0];
    const unmake = cardInHand(initial, 'unmake');
    let match = withBoard({ ...initial, completedTurns: 2 }, [
      { ...origin, cardId: target, power: 6 }, { ...adjacent, cardId: unmake, power: 1 },
    ]);
    const { player, opponent } = match.sides;
    const grasp = cardInHand(match, 'hollow-grasp');
    const remaining = player.hand.filter((id) => id !== grasp);
    const discarded = remaining.at(-1)!;
    if (!hasHand) match = {
      ...match, sides: { ...match.sides, player: { ...player, hand: [grasp], drawPile: [...player.drawPile, ...remaining] } },
    };
    expect(getLegalPlacementPositions(match, 'player', grasp, catalog)).toEqual([origin, adjacent]);
    const result = play(match, grasp);
    expect(result.board[origin.row][origin.column]).toEqual({ cardId: grasp, power: 6, shield: 0 });
    expect(result.sides.opponent.discardPile).toEqual([target]);
    expect(result.sides.opponent.hand).toEqual(opponent.hand);
    expect(result.sides.player.discardPile).toEqual(hasHand ? [discarded] : []);
    expect(result.sides.player.hand).toEqual(hasHand ? remaining.slice(0, -1) : []);
    expect(result.board[adjacent.row][adjacent.column]?.power).toBe(hasHand ? 2 : 1);
    const log = result.combatLog.at(-1)!.events.find((event) => event.type === 'cards-discarded');
    expect(log).toMatchObject({ seat: 'player', amount: hasHand ? 1 : 0 });
    expect(JSON.stringify(log)).not.toContain(discarded);
    const ended = endTurn(result);
    expect(ended.board[origin.row][origin.column]).toBeNull();
    expect(ended.sides.player.discardPile).toContain(grasp);
    expect(ended.combatLog.at(-1)?.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'card-removed', reason: 'destroy', cardId: grasp, sourceId: grasp }),
      expect.objectContaining({ type: 'attack-committed', contributors: [{ cardId: unmake, power: hasHand ? 2 : 1 }] }),
    ]));
    expectOneZonePerCard(ended);
  });

  it.each([false, true])('returns a Spark without triggering Overload with a full hand: %s', (fullHand) => {
    const initial = starterMatch(['wind', 'fire', 'life'], ['lightning', 'frost', 'void']);
    const cardId = initial.sides.opponent.hand[0];
    const distant = { row: 3, column: 3 };
    let match = withBoard(initial, [{ ...distant, cardId, power: 8 }]);
    if (fullHand) {
      const opponent = match.sides.opponent;
      const [drawn, ...drawPile] = opponent.drawPile;
      match = { ...match, sides: { ...match.sides, opponent: { ...opponent, hand: [...opponent.hand, drawn], drawPile } } };
    }
    const pending = play(match, cardInHand(match, 'crosswind'));
    expect(pending.pendingTarget).toMatchObject({ kind: 'return' });
    expect(getPendingTargetPositions(pending, catalog)).toEqual([distant]);
    expect(endTurn(pending)).toBe(pending);
    const result = select(pending, distant);
    expect(result.pendingTarget).toBeNull();
    expect(result.board[distant.row][distant.column]).toBeNull();
    expect(result.combatLog.at(-1)?.events).toEqual([
      expect.objectContaining({ type: 'card-returned', destination: fullHand ? 'discard' : 'hand', cardId }),
    ]);
    expectOneZonePerCard(result);
    if (fullHand) {
      expect(result.sides.opponent.discardPile).toContain(cardId);
    } else {
      const opponentTurn = endTurn(result);
      const replay = placeMatchCard(opponentTurn, { seat: 'opponent', cardId, position: distant }, catalog);
      expect(replay.board[distant.row][distant.column]).toEqual({ cardId, power: 3, shield: 0 });
    }
  });

  it.each(seats)('grows a board Unmake on a full-hand draw by %s', (seat) => {
    const initial = starterMatch(['void', 'fire', 'life'], ['frost', 'wind', 'lightning']);
    const unmake = cardInHand(initial, 'unmake');
    const staged = withBoard(initial, [{ ...origin, cardId: unmake, power: 1 }]);
    let match = { ...staged, activeSeat: seat };
    if (seat === 'player') {
      match = drawCard(match);
      expect(match.board[0][0]?.power).toBe(1);
    }
    const result = drawCard(match);
    expect(result.board[0][0]?.power).toBe(2);
    const [draw, trigger, power] = result.combatLog.at(-1)!.events;
    expect(draw).toMatchObject({ type: 'cards-drawn', overflow: 1 });
    expect(trigger).toMatchObject({ type: 'effect-triggered', trigger: 'discard', parentEventId: draw.id });
    expect(power).toMatchObject({ type: 'power-changed', cardId: unmake, amount: 1, parentEventId: trigger.id });
    expectOneZonePerCard(result);
  });

  it('Wildfire snapshots allied rune count, including itself, on Cast', () => {
    const initial = starterMatch(['fire', 'wind', 'life'], ['frost', 'void', 'lightning'], {
      fire: ['cinder', 'cinder', 'wildfire', 'furnace', 'scorch'],
    });
    const ally = cardInHand(initial, 'cinder');
    const enemy = initial.sides.opponent.hand[0];
    const match = withBoard(initial, [
      { ...origin, cardId: ally, power: 4 }, { ...adjacent, cardId: enemy, power: 4 },
    ]);
    const wildfire = cardInHand(match, 'wildfire');
    const cast = play(match, wildfire, { row: 0, column: 1 });
    expect(cast.board[0][1]).toEqual({ cardId: wildfire, power: 2, shield: 0 });
    const changed = play(cast, cardInHand(cast, 'cinder'), { row: 0, column: 2 });
    expect(changed.board[0][1]?.power).toBe(2);
    expectOneZonePerCard(changed);
  });

  it('Glacial Ward starts with its printed Shield and gains one Shield at End Turn', () => {
    const initial = starterMatch(['frost', 'fire', 'life'], ['wind', 'void', 'lightning'], {
      frost: ['glacial-ward', 'rimeguard', 'rimeguard', 'icebound', 'thaw'],
    });
    const ally = cardInHand(initial, 'rimeguard');
    const enemy = initial.sides.opponent.hand[0];
    const match = withBoard(initial, [
      { ...adjacent, cardId: ally, power: 4 }, { row: 3, column: 3, cardId: enemy, power: 2 },
    ]);
    const ward = cardInHand(match, 'glacial-ward');
    const cast = play(match, ward);
    const result = applyMatchCommand(cast, { type: 'end-turn', seat: 'player' }, EFFECT_TEST_CATALOG, () => 0.99);
    expect(result.board[0][0]).toEqual({ cardId: ward, power: 0, shield: 11 });
    expect(cast.board[0][0]?.shield).toBe(10);
    expect(getBoardShield(result, 'player')).toBe(11);
    expect(getBoardShield(result, 'opponent')).toBe(0);
  });

  it('Void Rend consumes a high-Power foe and Spark returns one seeded random adjacent enemy', () => {
    const initial = starterMatch(['void', 'fire', 'life'], ['lightning', 'frost', 'wind'], {
      void: ['void-shard', 'void-shard', 'void-shard', 'hollow-grasp', 'void-rend'],
    });
    const [diagonalCard, adjacentCard, distantCard] = initial.sides.player.hand;
    const [spark, allyToSpark] = initial.sides.opponent.hand;
    const match = withBoard(initial, [
      { ...origin, cardId: spark, power: 8 },
      { row: 0, column: 1, cardId: adjacentCard, power: 4 },
      { row: 1, column: 0, cardId: allyToSpark, power: 2 },
      { row: 1, column: 1, cardId: diagonalCard, power: 4 },
      { row: 3, column: 3, cardId: distantCard, power: 4 },
    ]);
    const rend = cardInHand(match, 'void-rend');
    const result = play(match, rend);
    expect(result.pendingTarget).toBeNull();
    expect(result.board[0][0]).toEqual({ cardId: rend, power: 8, shield: 0 });
    expect(result.board[0][1]?.cardId).toBe(adjacentCard);
    expect(result.board[1][0]?.cardId).toBe(allyToSpark);
    expect(result.board[1][1]).toBeNull();
    expect(result.board[3][3]?.cardId).toBe(distantCard);
    expect(result.sides.player.hand).toContain(diagonalCard);
    expectOneZonePerCard(result);
  });

  it('Thunderclap powers up each adjacent ally when consumed', () => {
    const initial = starterMatch(['lightning', 'fire', 'life'], ['frost', 'void', 'wind']);
    const thunderclap = cardInHand(initial, 'thunderclap');
    const [first, second, distant] = initial.sides.player.hand;
    const [enemy] = initial.sides.opponent.hand;
    const match = withBoard(initial, [
      { ...origin, cardId: thunderclap, power: 4 },
      { row: 0, column: 1, cardId: first, power: 2 },
      { row: 1, column: 1, cardId: second, power: 2 },
      { row: 3, column: 3, cardId: distant, power: 2 },
      { row: 1, column: 0, cardId: enemy, power: 4 },
    ]);
    const result = play(match, cardInHand(match, 'arcflash'));
    expect(result.board.map((row) => row.map((cell) => cell?.power ?? null))).toEqual([
      [8, 3, null, null], [4, 3, null, null], [null, null, null, null], [null, null, null, 2],
    ]);
    expectOneZonePerCard(result);
  });

  it.each([
    { discipline: 'frost', id: 'thaw', focus: 2 },
    { discipline: 'wind', id: 'squall', focus: 2 },
    { discipline: 'lightning', id: 'storm-spark', focus: 1 },
  ] as const)('$id grants its owner $focus Focus on Overload', ({ discipline, id, focus }) => {
    const opponent = [discipline, ...['frost', 'wind', 'lightning'].filter((other) => other !== discipline)];
    const initial = starterMatch(['void', 'life', 'fire'], opponent, {
      void: ['void-rend', 'void-shard', 'void-shard', 'hollow-grasp', 'unmake'],
      [discipline]: Array.from({ length: 5 }, () => id),
    });
    const target = initial.sides.opponent.hand[0];
    expect(initial.cards[target].definitionId).toBe(id);
    const match = withBoard(initial, [{ ...origin, cardId: target, power: 4 }]);
    const consumed = play(match, cardInHand(match, 'void-rend'));
    expect(consumed.sides.player.focus).toBe(0);
    expect(consumed.sides.opponent.focus).toBe(6 + focus);
  });

  it('caps Regrowth healing at max HP', () => {
    const initial = starterMatch(['life', 'fire', 'wind'], ['frost', 'void', 'lightning']);
    const board = withBoard(initial, [{ ...origin, cardId: cardInHand(initial, 'regrowth'), power: 2 }]);
    const match = { ...board, activeSeat: 'opponent' as const };
    const result = endTurn(match);
    expect(result.sides.player.health).toBe(10);
    expect(result.combatLog.at(-1)?.events).toContainEqual(expect.objectContaining({ type: 'health-healed', amount: 0, healthLeft: 10 }));
  });

  it.each(seats)('applies Furnace’s Cast damage directly to Health after consuming a %s rune', (owner) => {
    const initial = starterMatch(['fire', 'wind', 'life'], ['frost', 'void', 'lightning']);
    const [shielded] = initial.sides.player.hand;
    const consumed = initial.sides[owner].hand.find((id) => id !== shielded)!;
    const board = withBoard(initial, [
      { ...origin, cardId: shielded, power: 3, shield: 1 },
      { ...adjacent, cardId: consumed, power: 5 },
    ]);
    const match = { ...board, sides: { ...board.sides, player: { ...board.sides.player, health: 4 } } };
    const furnace = cardInHand(match, 'furnace');
    const result = play(match, furnace, adjacent);
    expect(result.board[adjacent.row][adjacent.column]).toEqual({ cardId: furnace, power: 5, shield: 0 });
    expect(result.sides.player.health).toBe(0);
    expect(result.sides.opponent.health).toBe(10);
    expect(result.sides[owner].discardPile).toContain(consumed);
    expect(result.board[origin.row][origin.column]?.cardId).toBe(shielded);
    expect(result.board[origin.row][origin.column]?.shield).toBe(1);
    expect(result.result).toEqual({ reason: 'health', winner: 'opponent' });
    expect(result.combatLog.at(-1)?.events).toContainEqual(expect.objectContaining({ type: 'self-damage-committed', amount: 5 }));
    expect(result.combatLog.at(-1)?.events.map(({ type }) => type)).toEqual([
      'card-played', 'card-removed', 'power-changed', 'effect-triggered', 'self-damage-committed',
      'health-damaged', 'match-ended',
    ]);
    expectOneZonePerCard(result);
  });

  it.each(['fire-lightning', 'frost-wind'] as const)('plays the %s preview matchup to a result', (matchup) => {
    const store = createCombatPreviewStore(matchup);
    const previewCatalog = SHARED_COMBAT_CATALOG;
    const first = store.getState().match;
    const [playerDiscipline, opponentDiscipline] = matchup.split('-');
    expect(first.sides.player.draftedDisciplines[0]).toBe(playerDiscipline);
    expect(first.sides.opponent.draftedDisciplines[0]).toBe(opponentDiscipline);
    for (let action = 0; action < 500 && !store.getState().match.result; action += 1) {
      const { match, dispatch } = store.getState();
      if (match.pendingTarget) {
        const [position] = getPendingTargetPositions(match, previewCatalog);
        dispatch({ type: 'select-target', seat: 'player', position });
        continue;
      }
      const cardId = match.sides.player.hand.find((id) => getLegalPlacementPositions(match, 'player', id, previewCatalog).length > 0);
      if (cardId) {
        const [position] = getLegalPlacementPositions(match, 'player', cardId, previewCatalog);
        dispatch({ type: 'place-card', seat: 'player', cardId, position });
      } else dispatch({ type: 'end-turn', seat: 'player' });
    }
    expect(store.getState().match.result).not.toBeNull();
    expectOneZonePerCard(store.getState().match);
  });
});
