import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDraftOptions } from './disciplineDraft';
import { advanceQuickPlay, createQuickPlayMatch, createQuickPlaySession } from './quickPlay';
import type { QuickPlaySession } from './quickPlay';
import { loadQuickPlayState, saveQuickPlayState } from './quickPlayPersistence';
import { applyMatchCommand, getBoardShield } from './sharedCombat';
import { LINE_CONTROL_CATALOG, SHARED_COMBAT_CATALOG } from './sharedCombatCatalog';
import { getPendingTargetPositions } from './sharedCombatEffects';
import { chooseLineControlCommand } from './lineControlOpponent';

function finishDraft(session: QuickPlaySession) {
  let ready = session;
  while (ready.draft?.activeSeat) {
    const [disciplineId] = getDraftOptions(ready.draft, 'player');
    ready = advanceQuickPlay(ready, { type: 'pick', disciplineId });
    while (ready.draft?.activeSeat === 'opponent') ready = advanceQuickPlay(ready, { type: 'opponent-draft-pick' });
  }
  return advanceQuickPlay(ready, { type: 'start-match' });
}

function useStorage() {
  const values = new Map<string, string>();
  vi.stubGlobal('window', { localStorage: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } });
  return values;
}

afterEach(() => vi.unstubAllGlobals());

describe('Quick Play', () => {
  it('resumes alternating draft picks and deals the selected decks deterministically', () => {
    useStorage();
    const initial = createQuickPlaySession(42);
    expect(advanceQuickPlay(initial, { type: 'start-match' })).toBe(initial);
    const picked = advanceQuickPlay(initial, { type: 'pick', disciplineId: 'fire' });
    expect(picked.draft?.picked.player).toEqual(['fire']);
    expect(picked.draft?.picked.opponent).toHaveLength(0);
    expect(picked.draft?.activeSeat).toBe('opponent');
    expect(picked.randomState).toBe(initial.randomState);
    expect(advanceQuickPlay(picked, { type: 'pick', disciplineId: 'frost' })).toBe(picked);
    saveQuickPlayState(picked);
    const restored = loadQuickPlayState();
    expect(restored).toEqual(picked);

    const reply = advanceQuickPlay(restored!, { type: 'opponent-draft-pick' });
    expect(reply.draft?.picked.opponent).toHaveLength(1);
    expect(reply.draft?.activeSeat).toBe('player');
    expect(advanceQuickPlay(reply, { type: 'opponent-draft-pick' })).toBe(reply);
    const locked = reply.draft!.picked.opponent[0];
    expect(advanceQuickPlay(reply, { type: 'pick', disciplineId: locked })).toBe(reply);

    const session = finishDraft(reply);
    expect(session).toEqual(finishDraft(advanceQuickPlay(picked, { type: 'opponent-draft-pick' })));
    const match = session.match!;
    const { player, opponent } = match.sides;
    expect(match.rules.objective).toBe('line-control');
    expect(match.combatLog).toMatchObject([{ action: 'start-turn', seat: match.activeSeat,
      events: [{ type: 'cards-drawn', amount: 1 }] }]);
    expect(player.draftedDisciplines).toContain('fire');
    expect(opponent.draftedDisciplines).toContain(locked);
    expect(new Set([...player.draftedDisciplines, ...opponent.draftedDisciplines]).size).toBe(6);
    for (const seat of ['player', 'opponent'] as const) {
      const handSize = seat === match.activeSeat ? 4 : 3;
      expect(match.sides[seat].hand).toHaveLength(handSize);
      expect(match.sides[seat].drawPile).toHaveLength(15 - handSize);
    }
    expect(advanceQuickPlay(session, { type: 'start-match' })).toBe(session);
  });

  it('runs a full match one command at a time and clears its save on completion', () => {
    const values = useStorage();
    values.set('necromancer-solo-state', 'separate Adventure save');
    let session = finishDraft(createQuickPlaySession(42));
    saveQuickPlayState(session);
    expect(loadQuickPlayState()).toEqual(session);
    expect(advanceQuickPlay(session, { type: 'end-turn', seat: 'player' })).toBe(session);
    for (let step = 0; step < 500 && !session.match!.result; step++) {
      const match = session.match!;
      if (match.activeSeat === 'player') {
        expect(advanceQuickPlay(session, { type: 'opponent-step' })).toBe(session);
        session = advanceQuickPlay(session, chooseLineControlCommand(match, LINE_CONTROL_CATALOG));
      } else {
        session = advanceQuickPlay(session, { type: 'opponent-step' });
        expect(session.match?.combatLog[match.combatLog.length]?.seat).toBe('opponent');
      }
      expect(session.match).not.toBe(match);
    }
    expect(session.match?.result).not.toBeNull();
    expect(advanceQuickPlay(session, { type: 'opponent-step' })).toBe(session);
    saveQuickPlayState(session);
    expect(loadQuickPlayState()).toBeNull();
    expect(values.get('necromancer-solo-state')).toBe('separate Adventure save');
  });

  it('plays Frost Blast before Rimeguard after resuming the opponent turn', () => {
    useStorage();
    const catalog = SHARED_COMBAT_CATALOG;
    const opening = createQuickPlayMatch(['fire', 'life', 'void'], 'player', () => 0.99);
    const match = applyMatchCommand(opening, { type: 'end-turn', seat: 'player' }, catalog, () => 0.99);
    const cards = Object.values(match.cards).filter(({ owner }) => owner === 'opponent');
    const frostBlast = cards.find(({ definitionId }) => definitionId === 'frost-blast')!.id;
    const rimeguard = cards.find(({ definitionId }) => definitionId === 'rimeguard')!.id;
    const hand = [rimeguard, frostBlast];
    const drawPile = cards.map(({ id }) => id).filter((id) => !hand.includes(id));
    saveQuickPlayState({ seed: 42, randomState: 42, draft: null, match: {
      ...match, sides: { ...match.sides, opponent: { ...match.sides.opponent, hand, drawPile } },
    } });

    const first = advanceQuickPlay(loadQuickPlayState()!, { type: 'opponent-step' });
    const second = advanceQuickPlay(first, { type: 'opponent-step' });
    expect(first.match?.combatLog.at(-1)?.events[0]).toMatchObject({ type: 'card-played', cardId: frostBlast });
    expect(second.match?.combatLog.at(-1)?.events[0]).toMatchObject({ type: 'card-played', cardId: rimeguard });
    expect(second.match?.board.flat()).toContainEqual({ cardId: frostBlast, power: 4, shield: 0 });
    expect(second.randomState).toBe(42);
  });

  it('lets Thunder Strike target either side and removes the destroyed rune’s Shield', () => {
    const values = useStorage();
    const catalog = SHARED_COMBAT_CATALOG;
    const random = () => 0.99;
    const ally = { row: 0, column: 0 };
    const enemy = { row: 3, column: 3 };
    const origin = { row: 0, column: 1 };
    let match = createQuickPlayMatch(['fire', 'life', 'lightning'], 'player', random);
    const cinder = match.sides.player.hand.find((id) => match.cards[id].definitionId === 'cinder')!;
    const rimeguard = match.sides.opponent.hand.find((id) => match.cards[id].definitionId === 'rimeguard')!;
    const shatter = Object.values(match.cards).find((card) => card.owner === 'player' && card.definitionId === 'lightning-shatter')!.id;
    if (!match.sides.player.hand.includes(shatter)) {
      const swapped = match.sides.player.hand.find((id) => id !== cinder)!;
      const hand = match.sides.player.hand.filter((id) => id !== swapped);
      match = { ...match, sides: { ...match.sides, player: { ...match.sides.player, hand: [...hand, shatter], drawPile: match.sides.player.drawPile.map((id) => id === shatter ? swapped : id) } } };
    }
    expect(match.sides.player.focus).toBe(3);
    match = applyMatchCommand(match, { type: 'place-card', seat: 'player', cardId: cinder, position: ally }, catalog, random);
    expect(match.sides.player.focus).toBe(0);
    match = applyMatchCommand(match, { type: 'end-turn', seat: 'player' }, catalog, random);
    expect(match.sides.opponent.health).toBe(94);
    expect(match.sides.opponent.focus).toBe(6);
    match = applyMatchCommand(match, { type: 'place-card', seat: 'opponent', cardId: rimeguard, position: enemy }, catalog, random);
    match = applyMatchCommand(match, { type: 'end-turn', seat: 'opponent' }, catalog, random);

    const cast = applyMatchCommand(match, { type: 'place-card', seat: 'player', cardId: shatter, position: origin }, catalog, random);
    expect(cast.board[0][1]).toEqual({ cardId: shatter, power: catalog.cards['lightning-shatter'].power, shield: 0 });
    expect(cast.sides.player.focus).toBe(3);
    expect(getPendingTargetPositions(cast, catalog)).toEqual([ally, enemy]);
    const session = { draft: null, match: cast, seed: 42, randomState: 42 };
    saveQuickPlayState(session);
    expect(loadQuickPlayState()).toEqual(session);
    const previous = {
      ...session, match: { ...cast,
        board: cast.board.map((row) => row.map((cell) => cell && { cardId: cell.cardId, power: cell.power })),
        sides: { player: { ...cast.sides.player, shield: 0 }, opponent: { ...cast.sides.opponent, shield: 5 } },
      },
    };
    values.set('massive-spell-quick-play', JSON.stringify({ version: 1, state: previous }));
    const restored = loadQuickPlayState()!;
    expect(restored.match?.board[3][3]).toMatchObject({ cardId: rimeguard, shield: 5 });
    expect(restored.match?.pendingTarget).toEqual(cast.pendingTarget);
    expect(restored.match?.combatLog).toEqual(cast.combatLog);
    expect(restored.randomState).toBe(session.randomState);
    const resolved = advanceQuickPlay(restored, { type: 'select-target', seat: 'player', position: enemy }).match!;
    expect(resolved.pendingTarget).toBeNull();
    expect(resolved.board[3][3]).toBeNull();
    expect(resolved.sides.opponent.discardPile).toContain(rimeguard);
    expect(getBoardShield(match, 'opponent')).toBe(4);
    expect(getBoardShield(resolved, 'opponent')).toBe(0);
    expect(resolved.board[0][0]?.cardId).toBe(cinder);
  });
});
