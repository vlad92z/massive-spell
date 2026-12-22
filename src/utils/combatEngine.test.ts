import { expect, it, vi } from 'vitest';
import type { CombatEngine } from '../types/combatEngine';
import { advanceAdventure, createAdventureSession } from './adventureSession';
import { getDraftOptions } from './disciplineDraft';
import { localCombatEngine } from './localCombatEngine';
import { advanceQuickPlay, createQuickPlayMatch } from './quickPlay';
import type { QuickPlaySession } from './quickPlay';

it('uses the injected Adventure engine for the opening deal and paid draws', async () => {
  let draft = advanceAdventure(createAdventureSession(42), {
    type: 'travel', target: { kind: 'road', tileKey: '0,0', roadId: 'right-75' },
  });
  while (draft.draft?.activeSeat) {
    const [disciplineId] = getDraftOptions(draft.draft, 'player');
    draft = advanceAdventure(draft, { type: 'pick', disciplineId });
    while (draft.draft?.activeSeat === 'opponent') draft = advanceAdventure(draft, { type: 'opponent-draft-pick' });
  }

  const engine = vi.fn<CombatEngine>(async (request) => {
    if (request.type !== 'command') return localCombatEngine(request);
    const { match } = request;
    const { player } = match.sides;
    const [first, chosen, ...rest] = player.drawPile;
    return localCombatEngine({ ...request, randomState: 123, match: {
      ...match, sides: { ...match.sides, player: { ...player, drawPile: [chosen, first, ...rest] } },
    } });
  });

  const started = await advanceAdventure(draft, { type: 'start-match' }, { combatEngine: engine });
  expect(started).toEqual(advanceAdventure(draft, { type: 'start-match' }));
  expect(engine).toHaveBeenNthCalledWith(1, expect.objectContaining({ type: 'start-match' }), undefined);

  const draw = { type: 'combat', command: { type: 'draw-card', seat: 'player' } } as const;
  const drawn = await advanceAdventure(started, draw, { combatEngine: engine });
  expect(drawn.match?.sides.player.hand.at(-1)).toBe(started.match?.sides.player.drawPile[1]);
  expect(drawn.match?.combatLog.at(-1)).toMatchObject({ action: 'draw-card', seat: 'player' });
  expect(drawn.randomState).toBe(123);
});

it('accepts an asynchronous opponent decision in Quick Play and ignores a cancelled response', async () => {
  const match = createQuickPlayMatch(['fire', 'frost', 'wind'], 'opponent', () => 0.5);
  const session: QuickPlaySession = { seed: 42, randomState: 42, draft: null, match };
  const action = { type: 'opponent-step' } as const;
  const engine = vi.fn<CombatEngine>(async (request) => localCombatEngine({ type: 'command',
    match, randomState: request.randomState, command: { type: 'draw-card', seat: 'opponent' },
  }));

  const controller = new AbortController();
  const inFlight = advanceQuickPlay(session, action, engine, controller.signal);
  controller.abort();
  expect(await inFlight).toBe(session);
  expect(engine).toHaveBeenCalledWith(expect.objectContaining({ type: 'opponent-step', match,
    policy: { type: 'turn-search' },
  }), controller.signal);

  const advanced = await advanceQuickPlay(session, action, engine);
  expect(advanced.match?.combatLog).toHaveLength(1);
  expect(advanced.match?.combatLog[0]).toMatchObject({ action: 'draw-card', seat: 'opponent' });
  expect(advanced.match?.sides.opponent.hand.at(-1)).toBe(match.sides.opponent.drawPile[0]);
});
