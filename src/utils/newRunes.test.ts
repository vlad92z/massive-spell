import { describe, expect, it } from 'vitest';
import { createQuickPlayMatch } from './quickPlay';
import { applyMatchCommand } from './sharedCombat';
import { SHARED_COMBAT_CATALOG as catalog } from './sharedCombatCatalog';

const random = () => 0.99;

describe('updated runes', () => {
  it.each([
    ['fire-shatter', 7, 0, 0],
    ['frost-shatter', 5, 4, 0],
    ['life-shatter', 6, 0, 6],
  ])('%s consumes a friendly rune and applies its effect', (definitionId, power, shield, healing) => {
    let match = createQuickPlayMatch(['fire', 'frost', 'life'], 'player', random);
    const rune = Object.values(match.cards).find((card) => card.owner === 'player' && card.definitionId === definitionId)!.id;
    const ally = Object.values(match.cards).find((card) => card.owner === 'player' && card.definitionId === 'cinder')!.id;
    const player = match.sides.player;
    match = { ...match, board: match.board.map((row, i) => i === 0 ? row.map((cell, j) => j === 0 ? { cardId: ally, power: 4 } : cell) : row),
      sides: { ...match.sides, player: { ...player, health: 50, hand: [...player.hand.filter((id) => id !== ally && id !== rune), rune], drawPile: player.drawPile.filter((id) => id !== ally && id !== rune) } } };
    const result = applyMatchCommand(match, { type: 'place-card', seat: 'player', cardId: rune, position: { row: 0, column: 0 } }, catalog, random);
    expect(result.board[0][0]).toEqual({ cardId: rune, power });
    expect(result.sides.player.shield).toBe(shield);
    expect(result.sides.player.health).toBe(50 + healing);
    expect(result.sides.player.discardPile).toContain(ally);
  });

  it('Void Tendrils makes both sides discard and triggers Supernova twice', () => {
    let match = createQuickPlayMatch(['fire', 'void', 'life'], 'player', random);
    const tendrils = Object.values(match.cards).find((card) => card.owner === 'player' && card.definitionId === 'void-shatter')!.id;
    const supernova = Object.values(match.cards).find((card) => card.owner === 'player' && card.definitionId === 'supernova')!.id;
    const player = match.sides.player;
    match = { ...match, activeSeat: 'opponent', board: match.board.map((row, i) => i === 0 ? row.map((cell, j) => j === 0 ? { cardId: tendrils, power: 1 } : j === 1 ? { cardId: supernova, power: 3 } : cell) : row),
      sides: { ...match.sides, player: { ...player, hand: player.hand.filter((id) => id !== tendrils && id !== supernova), drawPile: player.drawPile.filter((id) => id !== tendrils && id !== supernova) } } };
    const result = applyMatchCommand(match, { type: 'end-turn', seat: 'opponent' }, catalog, random);
    expect(result.sides.player.hand).toHaveLength(match.sides.player.hand.length - 1);
    expect(result.sides.opponent.hand).toHaveLength(match.sides.opponent.hand.length - 1);
    expect(result.board[0][1]?.power).toBe(5);
  });
});
