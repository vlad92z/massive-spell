import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { SoloStartScreen } from './SoloStartScreen';
import * as soloPersistence from '../utils/soloPersistence';
import * as combatPreviewStore from '../state/stores/combatPreviewStore';
import { getLegalPlacementPositions } from '../utils/sharedCombat';
import { STARTER_COMBAT_CATALOG } from '../utils/sharedCombatCatalog';
import { getPendingTargetPositions } from '../utils/sharedCombatEffects';

function renderSoloRoute(path: string) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <SoloStartScreen />
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('Adventure combat preview entry', () => {
  it('keeps the normal Adventure launch and offers the preview in development', () => {
    vi.stubEnv('DEV', true);

    const html = renderSoloRoute('/solo');

    expect(html).toContain('New Game');
    expect(html).toContain('Combat Preview');
    expect(html).not.toContain('Shared board');
  });

  it('renders the fixed 4×4 fixture in place of the Adventure launch', () => {
    vi.stubEnv('DEV', true);
    const loadSave = vi.spyOn(soloPersistence, 'loadSoloState');

    const html = renderSoloRoute('/solo?combat-preview=fixed');

    expect(html).toContain('Shared board');
    expect(html.match(/<tr>/g)).toHaveLength(4);
    expect(html.match(/aria-label="Empty square"/g)).toHaveLength(16);
    expect(html.match(/relative size-20 border-\[3px\]/g)).toHaveLength(16);
    expect(html).toContain('Cinder');
    expect(html).toContain('Fire vs Lightning');
    expect(html).toContain('Frost vs Wind');
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(3);
    expect(html).toContain('End Turn');
    expect(html).toContain('Back to Adventure');
    expect(html).not.toContain('New Game');
    expect(loadSave).not.toHaveBeenCalled();
  });

  it('shows the encounter restrictions before dealing a hand or showing the combat board', () => {
    vi.stubEnv('DEV', true);
    const html = renderSoloRoute('/solo?combat-preview&encounter=witch');
    expect(html).toContain('Discipline Draft');
    expect(html).toContain('Opponent starts with Wind.');
    expect(html).toContain('You cannot pick Lightning.');
    expect(html).toContain('aria-label="Wind · Reserved for Witch"');
    expect(html).toContain('aria-label="Lightning · Blocked by encounter"');
    expect(html).toContain('Furnace');
    expect(html).not.toContain('Shared board');
    expect(html).not.toContain('Start Match');
  });

  it('opens the Greenwood map for Adventure Preview', () => {
    vi.stubEnv('DEV', true);
    const html = renderSoloRoute('/solo?combat-preview=adventure');
    expect(html).toContain('Greenwood');
    expect(html).toContain('Traversable adventure map');
    expect(html).toContain('Explore right 75 road from tile 0, 0');
    expect(html).not.toContain('Arcane Dust');
  });

  it('overlays board stats on square artwork with a distinct border for each owner', () => {
    vi.stubEnv('DEV', true);
    const store = combatPreviewStore.createCombatPreviewStore();
    const { match, dispatch } = store.getState();
    dispatch({ type: 'place-card', seat: 'player', cardId: match.sides.player.hand[0], position: { row: 0, column: 0 } });
    dispatch({ type: 'end-turn', seat: 'player' });
    const renderStore = createStore(() => store.getState());
    vi.spyOn(combatPreviewStore, 'createCombatPreviewStore').mockReturnValue(renderStore);

    const html = renderSoloRoute('/solo?combat-preview=fixed');
    const playerCell = html.match(/<td aria-label="Player card, Cinder, 3 Power".*?<\/td>/)?.[0];
    const opponentCell = html.match(/<td aria-label="Opponent card, Rimeguard, 1 Power, 2 Shield".*?<\/td>/)?.[0];
    expect(playerCell).toContain('border-[#65baff]');
    expect(playerCell).toContain('alt="Cinder"');
    expect(playerCell).toContain('>P</span>3');
    expect(playerCell).not.toContain('>S</span>');
    expect(playerCell).not.toContain('>Cinder<');
    expect(opponentCell).toContain('border-[#ffa45e]');
    expect(opponentCell).toContain('alt="Rimeguard"');
    expect(opponentCell).toContain('>P</span>1');
    expect(opponentCell).toContain('>S</span>2');
  });

  it('renders the shield absorption and break under the attack that caused them', () => {
    vi.stubEnv('DEV', true);
    const store = combatPreviewStore.createCombatPreviewStore();
    const { match, dispatch } = store.getState();
    dispatch({ type: 'place-card', seat: 'player', cardId: match.sides.player.hand[0], position: { row: 0, column: 0 } });
    dispatch({ type: 'end-turn', seat: 'player' });
    dispatch({ type: 'end-turn', seat: 'player' });
    vi.spyOn(combatPreviewStore, 'createCombatPreviewStore').mockReturnValue(createStore(() => store.getState()));

    const html = renderSoloRoute('/solo?combat-preview=fixed');
    expect(html).toContain('Turn 3 · Arcane Apprentice · End Turn');
    expect(html).toContain('Attacked Goblin with 3 Power.');
    expect(html).toMatch(/Rimeguard \(R1 C2\) absorbed 2 damage.*Rimeguard \(R1 C3\) absorbed 1 damage.*Rimeguard \(R1 C2\) went to discard/);
  });

  it('highlights eligible Destroy targets and disables End Turn until a target is chosen', () => {
    vi.stubEnv('DEV', true);
    const store = combatPreviewStore.createCombatPreviewStore();
    const { match, dispatch } = store.getState();
    const catalog = STARTER_COMBAT_CATALOG;
    dispatch({ type: 'place-card', seat: 'player', cardId: match.sides.player.hand[0], position: { row: 0, column: 0 } });
    dispatch({ type: 'end-turn', seat: 'player' });
    dispatch({ type: 'end-turn', seat: 'player' });
    const current = store.getState().match;
    const scorch = current.sides.player.hand.find((id) => current.cards[id].definitionId === 'scorch')!;
    const [position] = getLegalPlacementPositions(current, 'player', scorch, catalog);
    dispatch({ type: 'place-card', seat: 'player', cardId: scorch, position });
    const targets = getPendingTargetPositions(store.getState().match, catalog);
    expect(targets.length).toBeGreaterThan(0);
    const renderFixture = vi.spyOn(combatPreviewStore, 'createCombatPreviewStore');
    renderFixture.mockReturnValue(createStore(() => store.getState()));

    const html = renderSoloRoute('/solo?combat-preview=fixed');
    expect(html).toContain('Select 1 card to destroy.');
    expect(html.match(/aria-label="Destroy at row \d+, column \d+"/g)).toHaveLength(targets.length);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>End Turn<\/button>/);

    dispatch({ type: 'select-target', seat: 'player', position: targets[0] });
    renderFixture.mockReturnValue(createStore(() => store.getState()));
    const resolved = renderSoloRoute('/solo?combat-preview=fixed');
    expect(resolved).not.toContain('Select 1 card to destroy.');
    expect(resolved).toContain('was destroyed by Scorch.');
    expect(resolved).toContain('title="End turn"');
  });

  it('renders the result and replay control after a complete preview match', () => {
    vi.stubEnv('DEV', true);
    const store = combatPreviewStore.createCombatPreviewStore();
    for (let round = 0; round < 40 && !store.getState().match.result; round += 1) {
      store.getState().dispatch({ type: 'end-turn', seat: 'player' });
    }

    expect(store.getState().match.result).toEqual({ reason: 'health', winner: 'opponent' });
    const finishedStore = createStore(() => store.getState());
    vi.spyOn(combatPreviewStore, 'createCombatPreviewStore').mockReturnValue(finishedStore);
    const html = renderSoloRoute('/solo?combat-preview=fixed');
    expect(html).toContain('Defeat');
    expect(html).toContain('0 HP');
    expect(html).toContain('Play Again');
    expect(html).not.toContain('>End Turn</button>');
  });

  it('loads the normal Adventure launch for the preview URL in production', () => {
    vi.stubEnv('DEV', false);

    const html = renderSoloRoute('/solo?combat-preview=fixed');

    expect(html).toContain('New Game');
    expect(html).not.toContain('Combat Preview');
    expect(html).not.toContain('Shared board');
  });
});
