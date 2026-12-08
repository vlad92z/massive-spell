import { describe, expect, it } from 'vitest';
import type { MatchSeat, SharedMatch } from '../types/sharedCombat';
import { createQuickPlayMatch } from './quickPlay';
import { applyMatchCommand } from './sharedCombat';
import { SHARED_COMBAT_CATALOG as catalog } from './sharedCombatCatalog';
import { resolveTimedPassives } from './sharedCombatEffects';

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
  it('Burn consumes and inherits power, then damages its owner', () => {
    let match = place(setup(), 'spark', 'opponent', 0);
    match = place(match, 'burn', 'player', 0);
    expect(match.board[0][0]?.power).toBe(4);
    expect(endEffects(match, 'player').sides.player.health).toBe(71);
  });
  it('Ice Block grants shield at end of turn and Tailwind refunds focus', () => {
    let match = place(setup(), 'ice-block', 'player', 0);
    match = endEffects(match, 'player');
    expect(match.sides.player.shield).toBe(4);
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
  it('Circuit returns to its owner when consumed, or stays discarded if the hand is full', () => {
    let match = place(setup(), 'circuit', 'opponent', 0);
    const id = match.board[0][0]!.cardId;
    match = place(match, 'burn', 'player', 0);
    expect(match.sides.opponent.hand).toContain(id);
    expect(match.sides.opponent.discardPile).not.toContain(id);
    let full = place(setup(), 'circuit', 'opponent', 0);
    const circuit = full.board[0][0]!.cardId;
    const side = full.sides.opponent;
    const drawn = side.drawPile.slice(0, Math.max(0, full.rules.handLimit - side.hand.length));
    full = { ...full, sides: { ...full.sides, opponent: { ...side, hand: [...side.hand, ...drawn], drawPile: side.drawPile.slice(drawn.length) } } };
    full = place(full, 'burn', 'player', 0);
    expect(full.sides.opponent.discardPile).toContain(circuit);
  });
});
