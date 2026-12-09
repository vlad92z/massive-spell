import { describe, expect, it } from 'vitest';
import type { MatchSeat, SharedMatch } from '../types/sharedCombat';
import { createQuickPlayMatch } from './quickPlay';
import { applyMatchCommand } from './sharedCombat';
import { SHARED_COMBAT_CATALOG as catalog } from './sharedCombatCatalog';
import { resolveTimedPassives } from './sharedCombatEffects';
import { isSavedMatch } from './sharedCombatPersistence';

const random = () => 0.99;
function setup() {
  return createQuickPlayMatch(['fire', 'frost', 'wind'], 'player', random);
}
function moveToHand(match: SharedMatch, definition: string, seat: MatchSeat): [SharedMatch, string] {
  const side = match.sides[seat];
  const id = [...side.hand, ...side.drawPile].find((card) => match.cards[card].definitionId === definition)!;
  return [{ ...match, sides: { ...match.sides, [seat]: { ...side, hand: [...side.hand.filter((card) => card !== id), id], drawPile: side.drawPile.filter((card) => card !== id) } } }, id];
}
function place(match: SharedMatch, definition: string, seat: MatchSeat, column: number) {
  const [ready, cardId] = moveToHand(match, definition, seat);
  const active = { ...ready, activeSeat: seat, sides: { ...ready.sides, [seat]: { ...ready.sides[seat], focus: 10 } } };
  return applyMatchCommand(active, { type: 'place-card', seat, cardId, position: { row: 0, column } }, catalog, random);
}
function endEffects(match: SharedMatch, seat: MatchSeat) {
  return resolveTimedPassives(match, seat, 'end-turn', { catalog, random, events: [], actionNumber: 1 });
}

describe('new starter runes', () => {
  it('Scorch powers every Fire rune including itself and damages its owner per Fire rune', () => {
    let match = place(setup(), 'scorch', 'player', 0);
    match = place(match, 'cinder', 'player', 1);
    match = endEffects(match, 'player');
    expect(match.board[0][0]?.power).toBe(1);
    expect(match.board[0][1]?.power).toBe(5);
    expect(match.sides.player.health).toBe(73);
  });
  it('Frost Nova converts the owner’s Shield into Power at the start of their turn', () => {
    let match = place(setup(), 'frost-nova', 'player', 0);
    match = place(match, 'rimeguard', 'player', 1);
    match = resolveTimedPassives(match, 'player', 'start-turn', { catalog, random, events: [], actionNumber: 1 });
    expect(match.sides.player.shield).toBe(0);
    expect(match.board[0][0]?.power).toBe(8);
  });
  it('Windstorm returns the highest-Power enemy rune on overload', () => {
    let match = place(setup(), 'windstorm', 'player', 0);
    match = place(match, 'spark', 'opponent', 1);
    const high = match.board[0][1]!.cardId;
    match = place(match, 'charge', 'opponent', 2);
    match = place(match, 'burn', 'player', 0);
    expect(match.board[0][1]).toBeNull();
    expect(match.sides.opponent.hand).toContain(high);
    expect(match.board[0][2]).not.toBeNull();
  });
  it('Supernova gains Power when either side discards', () => {
    let match = place(setup(), 'supernova', 'opponent', 0);
    match = place(match, 'void-blast', 'opponent', 1);
    expect(match.board[0][0]?.power).toBe(4);
  });
  it('Regrowth heals when a Life rune is consumed', () => {
    let match = setup();
    match = { ...match, sides: { ...match.sides, opponent: { ...match.sides.opponent, health: 65 } } };
    match = place(match, 'regrowth', 'opponent', 0);
    match = place(match, 'sprout', 'opponent', 1);
    match = place(match, 'burn', 'player', 1);
    expect(match.sides.opponent.health).toBe(67);
    expect(isSavedMatch(match)).toBe(true);
  });
  it('Shock gives its owner Focus when consumed', () => {
    let match = place(setup(), 'shock', 'opponent', 0);
    const focus = match.sides.opponent.focus;
    match = place(match, 'burn', 'player', 0);
    expect(match.sides.opponent.focus).toBe(focus + 1);
  });
  it('Pyre counts friendly runes once on cast, including itself, and takes the same damage', () => {
    let match = place(setup(), 'cinder', 'player', 0);
    match = place(match, 'pyre', 'player', 1);
    expect(match.board[0][1]?.power).toBe(2);
    expect(match.sides.player.health).toBe(73);
    match = place(match, 'gust', 'player', 2);
    expect(match.board[0][1]?.power).toBe(2);
  });
  it('Frost Blast gains one Power per owner Shield gain and persists its combat log', () => {
    let match = place(setup(), 'frost-blast', 'player', 0);
    match = place(match, 'sprout', 'opponent', 1);
    expect(match.board[0][0]?.power).toBe(1);
    match = place(match, 'rimeguard', 'player', 2);
    expect(match.board[0][0]?.power).toBe(2);
    match = place(match, 'ice-block', 'player', 3);
    match = endEffects(match, 'player');
    expect(match.board[0][0]?.power).toBe(3);
    expect(isSavedMatch(match)).toBe(true);
  });
  it('Whirlwind grants both players Focus', () => {
    const match = place(setup(), 'whirlwind', 'player', 0);
    expect(match.sides.player.focus).toBe(10);
    expect(match.sides.opponent.focus).toBe(7);
  });
  it('Void Blast discards one random rune from its owner’s hand', () => {
    const match = place(setup(), 'void-blast', 'opponent', 0);
    expect(match.sides.opponent.discardPile).toHaveLength(1);
    expect(match.board[0][0]?.power).toBe(6);
  });
  it('Healing Rain heals both players and Charge gains Power at end of turn', () => {
    let match = setup();
    match = { ...match, sides: { player: { ...match.sides.player, health: 70 }, opponent: { ...match.sides.opponent, health: 70 } } };
    match = place(match, 'healing-rain', 'opponent', 0);
    match = place(match, 'charge', 'opponent', 1);
    match = endEffects(match, 'opponent');
    expect(match.sides.player.health).toBe(72);
    expect(match.sides.opponent.health).toBe(72);
    expect(match.board[0][1]?.power).toBe(3);
  });
  it('Burn consumes and inherits power, then damages its owner at the start of their turn', () => {
    let match = place(setup(), 'spark', 'opponent', 0);
    match = place(match, 'burn', 'player', 0);
    expect(match.board[0][0]?.power).toBe(4);
    expect(endEffects(match, 'player').sides.player.health).toBe(75);
    const next = resolveTimedPassives(match, 'player', 'start-turn', { catalog, random, events: [], actionNumber: 1 });
    expect(next.sides.player.health).toBe(71);
  });
  it('Ice Block grants shield at end of turn and Tailwind refunds focus', () => {
    let match = place(setup(), 'ice-block', 'player', 0);
    match = endEffects(match, 'player');
    expect(match.sides.player.shield).toBe(3);
    match = place(match, 'tailwind', 'player', 1);
    expect(match.sides.player.focus).toBe(9);
  });
  it('Darkness destroys all tied lowest-power runes, including itself when tied', () => {
    let match = place(setup(), 'cinder', 'player', 0);
    match = place(match, 'spark', 'opponent', 1);
    match = place(match, 'darkness', 'opponent', 2);
    match = endEffects(match, 'opponent');
    expect(match.board[0].slice(0, 3)).toEqual([null, null, null]);
  });
  it('Restore counts itself and other friendly runes but not enemy runes', () => {
    let match = place(setup(), 'spark', 'opponent', 0);
    match = place(match, 'cinder', 'player', 1);
    match = { ...match, sides: { ...match.sides, opponent: { ...match.sides.opponent, health: 65 } } };
    match = place(match, 'restore', 'opponent', 2);
    expect(match.sides.opponent.health).toBe(67);
  });
  it('Circuit destroys adjacent friendly and enemy runes when consumed', () => {
    let match = place(setup(), 'circuit', 'opponent', 1);
    const circuit = match.board[0][1]!.cardId;
    match = place(match, 'spark', 'opponent', 0);
    match = place(match, 'cinder', 'player', 2);
    match = place(match, 'gust', 'player', 3);
    match = place(match, 'burn', 'player', 1);
    expect(match.board[0].map((cell) => cell && match.cards[cell.cardId].definitionId)).toEqual([null, 'burn', null, 'gust']);
    expect(match.sides.opponent.discardPile).toContain(circuit);
  });
});
