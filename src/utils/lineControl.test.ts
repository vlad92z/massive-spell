import { describe, expect, it } from 'vitest';
import type { MatchCommand, MatchSeat, SharedMatch } from '../types/sharedCombat';
import { chooseLineControlCommand } from './lineControlOpponent';
import { applyMatchCommand, createSharedMatch } from './sharedCombat';
import { createStarterRoster, LINE_CONTROL_CATALOG as catalog } from './sharedCombatCatalog';
import { isSavedMatch } from './sharedCombatPersistence';
import { getLineControl, LINE_CONTROL_RULES } from './sharedCombatQueries';

const random = () => 0.99;

function start() {
  return createSharedMatch({
    player: { roster: createStarterRoster('Player', 99), draftedDisciplines: ['fire', 'wind', 'lightning'] },
    opponent: { roster: createStarterRoster('Opponent', 99), draftedDisciplines: ['void', 'frost', 'life'] },
  }, catalog, random, LINE_CONTROL_RULES);
}

function idFor(match: SharedMatch, definitionId: string) {
  return Object.values(match.cards).find((card) => card.definitionId === definitionId)!.id;
}

function arrange(match: SharedMatch, placements: [number, number, string, number?][]): SharedMatch {
  const board = match.board.map((row) => [...row]);
  const sides = { ...match.sides };
  for (const [row, column, definitionId, power = catalog.cards[definitionId].power] of placements) {
    const cardId = idFor(match, definitionId);
    board[row][column] = { cardId, power, shield: 0 };
    const { owner } = match.cards[cardId];
    const side = sides[owner];
    sides[owner] = {
      ...side, hand: side.hand.filter((id) => id !== cardId), drawPile: side.drawPile.filter((id) => id !== cardId),
    };
  }
  return { ...match, board, sides };
}

function act(match: SharedMatch, command: MatchCommand) {
  return applyMatchCommand(match, command, catalog, random);
}

function play(match: SharedMatch, definitionId: string, row: number, column: number) {
  return act(match, { type: 'place-card', seat: match.activeSeat, cardId: idFor(match, definitionId), position: { row, column } });
}

function pass(match: SharedMatch) {
  return act(match, { type: 'end-turn', seat: match.activeSeat });
}

function withNoCardsToPlay(match: SharedMatch): SharedMatch {
  const clear = (seat: MatchSeat) => ({ ...match.sides[seat], hand: [], drawPile: [], discardPile: [] });
  return { ...match, sides: { player: clear('player'), opponent: clear('opponent') } };
}

describe('line control', () => {
  it('deals three, starts each turn with a draw, and advances immediately after a legal play', () => {
    const initial = start();
    expect(initial.sides.player.hand).toHaveLength(4);
    expect(initial.sides.opponent.hand).toHaveLength(3);
    expect(pass(initial)).toBe(initial);
    expect(act(initial, { type: 'draw-card', seat: 'player' })).toBe(initial);

    const after = play(initial, 'cinder', 0, 0);
    expect(after.activeSeat).toBe('opponent');
    expect(after.completedTurns).toBe(1);
    expect(after.sides.player.hand).toHaveLength(3);
    expect(after.sides.opponent.hand).toHaveLength(4);
    expect(after.combatLog.flatMap(({ events }) => events.map(({ type }) => type)))
      .toEqual(['cards-drawn', 'card-played', 'cards-drawn']);
    expect(act(after, { type: 'place-card', seat: 'player', cardId: idFor(after, 'pyre'), position: { row: 1, column: 1 } })).toBe(after);
  });

  it('counts the rows and columns separately, with ties neutral', () => {
    const match = arrange(start(), [[0, 0, 'cinder'], [1, 0, 'void-shard'], [1, 1, 'scorch']]);
    const { rows, columns, points } = getLineControl(match);
    expect(rows.slice(0, 2)).toEqual([{ player: 5, opponent: 0 }, { player: 4, opponent: 5 }]);
    expect(columns[0]).toEqual({ player: 5, opponent: 5 });
    expect(points).toEqual({ player: 2, opponent: 1 });
  });

  it('waits for targeting before scoring a win and resumes the pending play from a save', () => {
    const initial = arrange(start(), [[0, 0, 'cinder'], [1, 1, 'scorch'], [2, 2, 'void-shard']]);
    const cardId = idFor(initial, 'fire-shatter');
    const player = initial.sides.player;
    const ready = { ...initial, sides: { ...initial.sides, player: {
      ...player, hand: [...player.hand, cardId], drawPile: player.drawPile.filter((id) => id !== cardId),
    } } };
    const played = play(ready, 'fire-shatter', 3, 3);
    expect(getLineControl(played).points.player).toBe(6);
    expect(played.result).toBeNull();
    expect(played.activeSeat).toBe('player');
    expect(pass(played)).toBe(played);
    const restored: unknown = JSON.parse(JSON.stringify(played));
    expect(isSavedMatch(restored)).toBe(true);
    if (!isSavedMatch(restored)) throw new Error('Invalid match save');

    const choose = (row: number, column: number) => act(restored, { type: 'select-target', seat: 'player', position: { row, column } });
    expect(choose(0, 0).result).toBeNull();
    expect(choose(0, 0).activeSeat).toBe('opponent');
    const won = choose(2, 2);
    expect(won.result).toEqual({ reason: 'line-control', winner: 'player' });
    expect(won.sides.opponent.hand).toHaveLength(3);
    expect(isSavedMatch(won, true)).toBe(true);
    expect(chooseLineControlCommand(restored, catalog)).toMatchObject({ type: 'select-target', position: { row: 2, column: 2 } });
  });

  it('draws bonus runes during a play without providing another placement', () => {
    const initial = start();
    const cardId = idFor(initial, 'tailwind');
    const player = initial.sides.player;
    const ready = { ...initial, sides: { ...initial.sides, player: {
      ...player, hand: [...player.hand, cardId], drawPile: player.drawPile.filter((id) => id !== cardId),
    } } };
    const after = play(ready, 'tailwind', 0, 0);
    expect(after.activeSeat).toBe('opponent');
    expect(after.sides.player.hand).toHaveLength(ready.sides.player.hand.length);
    expect(after.combatLog[1].events).toContainEqual(expect.objectContaining({ type: 'cards-drawn', seat: 'player', amount: 1 }));
  });

  it('ends on the second unchanged pass and awards the lead or a draw', () => {
    const leading = withNoCardsToPlay(arrange(start(), [[0, 0, 'cinder']]));
    const first = pass(leading);
    expect(first.result).toBeNull();
    expect(first.lineControl?.previousPassWasQuiet).toBe(true);
    expect(pass(first).result).toEqual({ reason: 'stalemate', winner: 'player' });
    expect(pass(pass(withNoCardsToPlay(start()))).result).toEqual({ reason: 'stalemate', winner: null });
  });

  it('breaks a string of passes when a passive changes the board', () => {
    const initial = withNoCardsToPlay(arrange(start(), [[0, 0, 'charge', 1], [1, 1, 'darkness', 5]]));
    const first = pass(initial);
    expect(first.board[0][0]?.power).toBe(2);
    expect(first.lineControl?.previousPassWasQuiet).toBe(false);
    const second = pass(first);
    expect(second.board[0][0]).toBeNull();
    expect(second.result).toBeNull();
    expect(second.lineControl?.previousPassWasQuiet).toBe(false);
  });
});
