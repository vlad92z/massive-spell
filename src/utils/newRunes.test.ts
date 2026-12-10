import { describe, expect, it } from 'vitest';
import { createQuickPlayMatch } from './quickPlay';
import { applyMatchCommand } from './sharedCombat';
import { SHARED_COMBAT_CATALOG as catalog } from './sharedCombatCatalog';
import { isSavedMatch } from './sharedCombatPersistence';

const random = () => 0.99;

describe('updated runes', () => {
  it.each([
    ['frost-shatter', 8, 6, 0],
    ['life-shatter', 6, 2, 8],
  ])('%s consumes a friendly rune and applies its effect', (definitionId, power, shield, healing) => {
    let match = createQuickPlayMatch(['fire', 'frost', 'life'], 'player', random);
    const rune = Object.values(match.cards).find((card) => card.owner === 'player' && card.definitionId === definitionId)!.id;
    const ally = Object.values(match.cards).find((card) => card.owner === 'player' && card.definitionId === 'cinder')!.id;
    const player = match.sides.player;
    match = { ...match, board: match.board.map((row, i) => i === 0 ? row.map((cell, j) => j === 0 ? { cardId: ally, power: 4, shield: 2 } : cell) : row),
      sides: { ...match.sides, player: { ...player, health: 50, hand: [...player.hand.filter((id) => id !== ally && id !== rune), rune], drawPile: player.drawPile.filter((id) => id !== ally && id !== rune) } } };
    const result = applyMatchCommand(match, { type: 'place-card', seat: 'player', cardId: rune, position: { row: 0, column: 0 } }, catalog, random);
    expect(result.board[0][0]).toEqual({ cardId: rune, power, shield });
    expect(result.sides.player.health).toBe(50 + healing);
    expect(result.sides.player.discardPile).toContain(ally);
  });

  it('Enflame targets and destroys a rune without consuming it', () => {
    let match = createQuickPlayMatch(['fire', 'frost', 'life'], 'player', random);
    const rune = Object.values(match.cards).find((card) => card.owner === 'player' && card.definitionId === 'fire-shatter')!.id;
    const target = Object.values(match.cards).find((card) => card.owner === 'player' && card.definitionId === 'cinder')!.id;
    const player = match.sides.player;
    match = { ...match, board: match.board.map((row, i) => i === 0 ? row.map((cell, j) => j === 0 ? { cardId: target, power: 5, shield: 3 } : cell) : row),
      sides: { ...match.sides, player: { ...player, hand: [...player.hand.filter((id) => id !== target && id !== rune), rune], drawPile: player.drawPile.filter((id) => id !== target && id !== rune) } } };
    const placed = applyMatchCommand(match, { type: 'place-card', seat: 'player', cardId: rune, position: { row: 0, column: 1 } }, catalog, random);
    expect(isSavedMatch(placed)).toBe(true);
    const result = applyMatchCommand(placed, { type: 'select-target', seat: 'player', position: { row: 0, column: 0 } }, catalog, random);
    expect(result.board[0][0]).toBeNull();
    expect(result.board[0][1]).toEqual({ cardId: rune, power: 1, shield: 0 });
    expect(result.sides.player.discardPile).toContain(target);
    expect(result.sides.player.health).toBe(91);
  });

  it('Void Tendrils makes both sides discard and triggers Supernova twice', () => {
    let match = createQuickPlayMatch(['fire', 'void', 'life'], 'player', random);
    const tendrils = Object.values(match.cards).find((card) => card.owner === 'player' && card.definitionId === 'void-shatter')!.id;
    const supernova = Object.values(match.cards).find((card) => card.owner === 'player' && card.definitionId === 'supernova')!.id;
    const player = match.sides.player;
    match = { ...match, activeSeat: 'opponent', board: match.board.map((row, i) => i === 0 ? row.map((cell, j) => j === 0 ? { cardId: tendrils, power: 1, shield: 0 } : j === 1 ? { cardId: supernova, power: 3, shield: 0 } : cell) : row),
      sides: { ...match.sides, player: { ...player, hand: player.hand.filter((id) => id !== tendrils && id !== supernova), drawPile: player.drawPile.filter((id) => id !== tendrils && id !== supernova) } } };
    const result = applyMatchCommand(match, { type: 'end-turn', seat: 'opponent' }, catalog, random);
    expect(result.sides.player.hand).toHaveLength(match.sides.player.hand.length - 1);
    expect(result.sides.opponent.hand).toHaveLength(match.sides.opponent.hand.length - 1);
    expect(result.board[0][1]?.power).toBe(7);
  });
});
