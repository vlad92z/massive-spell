import { describe, expect, it } from 'vitest';
import type { CharacterRoster, MatchEntry, MatchSeat, SharedMatch } from '../types/sharedCombat';
import { createCombatPreviewStore, PREVIEW_COMBAT_CATALOG } from '../state/stores/combatPreviewStore';
import { createSharedMatch, getBoardPower, getLegalPlacementPositions, placeMatchCard } from './sharedCombat';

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
      expect(hand).toHaveLength(2);
      expect(drawPile).toHaveLength(13);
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
    const match = createSharedMatch(entries, catalog, () => 0.99, { rows: 3, columns: 5, firstSeat: 'opponent' });
    const [cardId] = match.sides.opponent.hand;
    const position = { row: 2, column: 4 };
    expect(match.board.map((row) => row.length)).toEqual([5, 5, 5]);
    expect(getLegalPlacementPositions(match, 'opponent', cardId)).toHaveLength(15);

    const placed = placeMatchCard(match, { seat: 'opponent', cardId, position }, catalog);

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
    const { match, placeCard } = store.getState();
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
