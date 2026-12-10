import { describe, expect, it } from 'vitest';
import type { CombatCatalog, SharedMatch } from '../types/sharedCombat';
import { createQuickPlayMatch } from './quickPlay';
import { applyMatchCommand } from './sharedCombat';
import { SHARED_COMBAT_CATALOG } from './sharedCombatCatalog';
import { chooseTurnSearchCommand } from './sharedCombatTurnSearch';

const seat = 'player';
const random = () => 0.99;
const catalog: CombatCatalog = SHARED_COMBAT_CATALOG;

function arrangeTurn(handDefinitions: string[], boardDefinitions: string[] = [], focus = 6) {
  const initial = createQuickPlayMatch(['fire', 'lightning', 'void'], seat, random);
  const ids = Object.fromEntries(Object.values(initial.cards).map(({ id, definitionId }) => [definitionId, id]));
  const hand = handDefinitions.map((definition) => ids[definition]);
  const board = initial.board.map((row, index) => index === 0 ? row.map((_, column) => {
    const cardId = ids[boardDefinitions[column]];
    if (!cardId) return null;
    const { power, shield } = catalog.cards[initial.cards[cardId].definitionId];
    return { cardId, power, shield };
  }) : row);

  const match: SharedMatch = { ...initial, board, sides: {
    player: { ...initial.sides.player, focus, hand, drawPile: Object.values(initial.cards)
      .filter(({ owner, definitionId, id }) => owner === seat && !hand.includes(id) && !boardDefinitions.includes(definitionId))
      .map(({ id }) => id) },
    opponent: { ...initial.sides.opponent,
      hand: initial.sides.opponent.hand.filter((id) => !boardDefinitions.includes(initial.cards[id].definitionId)),
      drawPile: initial.sides.opponent.drawPile.filter((id) => !boardDefinitions.includes(initial.cards[id].definitionId)),
    },
  } };
  return { match, ids };
}

describe('turn search', () => {
  it('plays Supernova before Void Blast to gain Power from its discard', () => {
    const { match, ids } = arrangeTurn(['void-blast', 'supernova', 'pyre']);
    const first = chooseTurnSearchCommand(match, catalog);
    expect(first).toMatchObject({ type: 'place-card', cardId: ids.supernova });
    const placed = applyMatchCommand(match, first, catalog, random);
    expect(chooseTurnSearchCommand(placed, catalog)).toMatchObject({ type: 'place-card', cardId: ids['void-blast'] });
  });

  it('targets its own Circuit when the Overload removes two more valuable enemy runes', () => {
    const { match, ids } = arrangeTurn(['void-shatter'], ['gust', 'circuit', 'rimeguard'], 3);
    const threatened = { ...match, board: match.board.map((row) => row.map((cell) =>
      cell && match.cards[cell.cardId].owner === 'opponent' ? { ...cell, power: 7 } : cell)) };
    const placement = chooseTurnSearchCommand(threatened, catalog);
    expect(placement).toMatchObject({ type: 'place-card', cardId: ids['void-shatter'] });
    const pending = applyMatchCommand(threatened, placement, catalog, random);
    const target = chooseTurnSearchCommand(pending, catalog);
    expect(target).toEqual({ type: 'select-target', seat, position: { row: 0, column: 1 } });
    const resolved = applyMatchCommand(pending, target, catalog, random);
    expect(resolved.pendingTarget).toBeNull();
    expect(resolved.sides.opponent.discardPile).toEqual(expect.arrayContaining([ids.gust, ids.rimeguard]));
  });

  it('overflows a full hand to power Supernova and ignores the order of the hidden draw pile', () => {
    const { match } = arrangeTurn(['scorch', 'cinder', 'pyre', 'spark', 'shock', 'charge'], ['supernova'], 1);
    const decision = chooseTurnSearchCommand(match, catalog);
    expect(decision).toEqual({ type: 'draw-card', seat });
    const reversed = { ...match, sides: { ...match.sides, player: {
      ...match.sides.player, drawPile: [...match.sides.player.drawPile].reverse(),
    } } };
    expect(chooseTurnSearchCommand(reversed, catalog)).toEqual(decision);
    const result = applyMatchCommand(match, decision, catalog, random);
    expect(result.board[0][0]?.power).toBe(catalog.cards.supernova.power + 1);
  });

  it('ends a lethal turn without spending more Focus', () => {
    const { match } = arrangeTurn(['cinder'], ['void-blast']);
    const lethal = { ...match, sides: { ...match.sides, opponent: { ...match.sides.opponent, health: 6 } } };
    expect(chooseTurnSearchCommand(lethal, catalog)).toEqual({ type: 'end-turn', seat });
  });
});
