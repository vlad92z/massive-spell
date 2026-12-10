import { describe, expect, it } from 'vitest';
import type { MatchSeat, SharedMatch } from '../types/sharedCombat';
import { createQuickPlayMatch } from './quickPlay';
import { applyMatchCommand } from './sharedCombat';
import { SHARED_COMBAT_CATALOG as catalog } from './sharedCombatCatalog';
import { resolveSeatPassives } from './sharedCombatEffects';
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
  return resolveSeatPassives(match, seat, 'end-turn', { catalog, random, events: [], actionNumber: 1 });
}

describe('new starter runes', () => {
  it('Scorch powers every Fire rune including itself and damages its owner per Fire rune', () => {
    let match = place(setup(), 'scorch', 'player', 0);
    expect(match.board[0][0]?.power).toBe(1);
    match = place(match, 'cinder', 'player', 1);
    match = endEffects(match, 'player');
    expect(match.board[0][0]?.power).toBe(2);
    expect(match.board[0][1]?.power).toBe(5);
    expect(match.sides.player.health).toBe(73);
  });
  it('Frost Nova counts each shielded rune on both sides once on cast', () => {
    let match = place(setup(), 'rimeguard', 'player', 0);
    match = place(match, 'sprout', 'opponent', 1);
    match = place(match, 'frost-nova', 'player', 2);
    expect(match.board[0][0]).toMatchObject({ power: 2, shield: 2 });
    expect(match.board[0][1]?.shield).toBe(6);
    expect(match.board[0][2]).toMatchObject({ power: 3, shield: 2 });
    match = place(match, 'ice-block', 'player', 3);
    match = endEffects(match, 'player');
    expect(match.board[0][2]).toMatchObject({ power: 3, shield: 3 });
  });
  it('Frost Nova can be cast with no Shield', () => {
    const match = place(setup(), 'frost-nova', 'player', 0);
    expect(match.board[0][0]).toMatchObject({ power: 3, shield: 0 });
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
    expect(match.board[0][0]?.power).toBe(3);
  });
  it('Regrowth heals on its own play and later friendly plays', () => {
    let match = setup();
    match = { ...match, sides: { ...match.sides, opponent: { ...match.sides.opponent, health: 65 } } };
    match = place(match, 'regrowth', 'opponent', 0);
    expect(match.sides.opponent.health).toBe(67);
    match = place(match, 'cinder', 'player', 1);
    expect(match.sides.opponent.health).toBe(67);
    match = place(match, 'void-blast', 'opponent', 2);
    expect(match.sides.opponent.health).toBe(69);
    expect(match.combatLog.at(-1)?.events).toEqual([
      expect.objectContaining({ type: 'card-played', id: expect.any(String) }),
      expect.objectContaining({ type: 'effect-triggered', trigger: 'friendly-play' }),
      expect.objectContaining({ type: 'health-healed', seat: 'opponent', amount: 2 }),
      expect.objectContaining({ type: 'effect-triggered', trigger: 'cast' }),
      expect.objectContaining({ type: 'cards-discarded' }),
    ]);
    expect(isSavedMatch(match)).toBe(true);
  });
  it('Shock gives its owner Focus when consumed', () => {
    let match = place(setup(), 'shock', 'opponent', 0);
    const focus = match.sides.opponent.focus;
    match = place(match, 'burn', 'player', 0);
    expect(match.sides.opponent.focus).toBe(focus + 2);
  });
  it('Pyre counts friendly runes once on cast, including itself, and takes the same damage', () => {
    let match = place(setup(), 'cinder', 'player', 0);
    match = place(match, 'pyre', 'player', 1);
    expect(match.board[0][1]?.power).toBe(2);
    expect(match.sides.player.health).toBe(73);
    match = place(match, 'gust', 'player', 2);
    expect(match.board[0][1]?.power).toBe(2);
  });
  it('Ice Gorge gains Power for shielded plays from either side and persists its combat log', () => {
    let match = place(setup(), 'frost-blast', 'player', 0);
    match = place(match, 'sprout', 'opponent', 1);
    expect(match.board[0][0]?.power).toBe(4);
    match = place(match, 'rimeguard', 'player', 2);
    expect(match.board[0][0]?.power).toBe(5);
    match = place(match, 'ice-block', 'player', 3);
    match = endEffects(match, 'player');
    expect(match.board[0][0]?.power).toBe(5);
    expect(isSavedMatch(match)).toBe(true);
  });
  it('Whirlwind grants both players Focus', () => {
    const match = place(setup(), 'whirlwind', 'player', 0);
    expect(match.sides.player.focus).toBe(9);
    expect(match.sides.opponent.focus).toBe(8);
  });
  it('Void Blast discards one random rune from its owner’s hand', () => {
    const match = place(setup(), 'void-blast', 'opponent', 0);
    expect(match.sides.opponent.discardPile).toHaveLength(1);
    expect(match.board[0][0]?.power).toBe(5);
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
  it('Burn inherits the consumed Power and damages its owner before attacking', () => {
    let match = place(setup(), 'sprout', 'opponent', 0);
    match = place(match, 'burn', 'player', 0);
    expect(match.board[0][0]).toMatchObject({ power: 3, shield: 6 });
    expect(match.sides.player.health).toBe(72);
    const ended = applyMatchCommand(match, { type: 'end-turn', seat: 'player' }, catalog, random);
    expect(ended.sides.player.health).toBe(69);
    expect(ended.sides.opponent.health).toBe(72);
    const events = ended.combatLog.find((entry) => entry.action === 'end-turn')?.events;
    expect(events?.map(({ type }) => type)).toEqual([
      'effect-triggered', 'self-damage-committed', 'health-damaged', 'attack-committed', 'health-damaged',
    ]);
  });
  it('Frost Armor grants one Shield to every Frost rune, including itself, at End Turn', () => {
    let match = place(setup(), 'ice-block', 'player', 0);
    match = place(match, 'rimeguard', 'player', 1);
    match = place(match, 'tailwind', 'player', 2);
    expect(match.sides.player.focus).toBe(8);
    match = place(match, 'sprout', 'opponent', 3);
    match = endEffects(match, 'player');
    expect(match.board[0].map((cell) => cell?.shield)).toEqual([1, 3, 0, 6]);
  });
  it('Darkness destroys all tied lowest-power runes, including itself when tied', () => {
    let match = place(setup(), 'restore', 'player', 0);
    match = place(match, 'spark', 'opponent', 1);
    match = place(match, 'darkness', 'opponent', 2);
    match = endEffects(match, 'opponent');
    expect(match.board[0].slice(0, 3)).toEqual([null, expect.objectContaining({ power: 4 }), null]);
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
