import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SharedAdventureView } from '../features/gameplay/components/SharedAdventureView';
import { SharedCombatView } from '../features/gameplay/components/SharedCombatView';
import { getCombatBoardMotion, RUNE_FADE_MS } from '../features/gameplay/components/combatBoardMotion';
import { createCombatPreviewStore } from '../state/stores/combatPreviewStore';
import { advanceAdventure, createAdventureSession } from '../utils/adventureSession';
import { saveSoloState } from '../utils/soloPersistence';
import { applyMatchCommand, getLegalPlacementPositions } from '../utils/sharedCombat';
import { STARTER_COMBAT_CATALOG } from '../utils/sharedCombatCatalog';
import { getPendingTargetPositions } from '../utils/sharedCombatEffects';
import type { SharedMatch } from '../types/sharedCombat';
import { SoloStartScreen } from './SoloStartScreen';

function renderSoloRoute(path = '/solo') {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><SoloStartScreen /></MemoryRouter>);
}

function renderCombat(match: SharedMatch) {
  return renderToStaticMarkup(<SharedCombatView match={match} dispatch={() => null} />);
}

afterEach(() => vi.unstubAllGlobals());

describe('Adventure route', () => {
  it.each(['/solo', '/solo?combat-preview=fixed'])('offers the Adventure start at %s', (path) => {
    const html = renderSoloRoute(path);
    expect(html).toContain('New Run');
    expect(html).not.toContain('Continue Run');
    expect(html).not.toContain('Shared board');
  });

  it('offers Continue Run when a saved session exists', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('window', { localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    } });
    saveSoloState(createAdventureSession(42));
    expect(renderSoloRoute()).toContain('Continue Run');
  });

  it('renders the map and a draft from their session phases', () => {
    const session = createAdventureSession(42);
    const render = (initialSession: typeof session) => renderToStaticMarkup(
      <SharedAdventureView initialSession={initialSession} onExit={() => {}} />,
    );
    const map = render(session);
    expect(map).toContain('Greenwood');
    expect(map).toContain('Traversable adventure map');
    expect(map).toContain('Explore right 75 road from tile 0, 0');
    const draft = render(advanceAdventure(session, { type: 'travel', target: { kind: 'road', tileKey: '0,0', roadId: 'right-75' } }));
    expect(draft).toContain('Discipline Draft');
    expect(draft).toContain('Goblin');
    expect(draft).not.toContain('Shared board');
  });

  it('renders square artwork, ownership, Power, and Shield while keeping undrawn identities private', () => {
    const store = createCombatPreviewStore();
    const { match, dispatch } = store.getState();
    const opening = renderCombat(match);
    expect(opening.match(/<tr>/g)).toHaveLength(4);
    expect(opening.match(/aria-label="Empty square"/g)).toHaveLength(16);
    expect(opening).toContain('5 Focus · 5 runes in hand');
    expect(opening).toContain('Draw · 1 Focus');
    expect(opening).not.toContain('Rimeguard');
    expect(opening).not.toContain('Round 1 / 40');
    expect(opening).not.toContain('border-[#65baff]');
    expect(opening.match(/<section aria-label="Player".*?<\/section>/)?.[0]).toContain('wizard.png');
    expect(opening.match(/<section aria-label="Opponent".*?<\/section>/)?.[0]).toContain('goblin.png');

    dispatch({ type: 'place-card', seat: 'player', cardId: match.sides.player.hand[0], position: { row: 0, column: 0 } });
    dispatch({ type: 'end-turn', seat: 'player' });
    const html = renderCombat(store.getState().match);
    const playerCell = html.match(/<td aria-label="Player rune, Cinder, 3 Power".*?<\/td>/)?.[0];
    const opponentCell = html.match(/<td aria-label="Opponent rune, Rimeguard, 1 Power, 2 Shield".*?<\/td>/)?.[0];
    expect(playerCell).toContain('border-[#65baff]');
    expect(playerCell).toContain('alt="Cinder"');
    expect(playerCell).toContain('>P</span>3');
    expect(playerCell).not.toContain('>S</span>');
    expect(opponentCell).toContain('border-[#ffa45e]');
    expect(opponentCell).toContain('alt="Rimeguard"');
    expect(opponentCell).toContain('>P</span>1');
    expect(opponentCell).toContain('>S</span>2');

    dispatch({ type: 'end-turn', seat: 'player' });
    const attacked = renderCombat(store.getState().match);
    expect(attacked).toContain('Attacked Goblin with 3 Power.');
    expect(attacked).toMatch(/Rimeguard \(R1 C2\) absorbed 2 damage.*Rimeguard \(R1 C3\) absorbed 1 damage.*Rimeguard \(R1 C2\) went to discard/);
  });

  it('renders the placed rune and removal layers with the appropriate fade timing', () => {
    const { match } = createCombatPreviewStore('fire-lightning').getState();
    const catalog = STARTER_COMBAT_CATALOG;
    const position = { row: 0, column: 0 };
    const cinder = match.sides.player.hand.find((id) => match.cards[id].definitionId === 'cinder')!;
    const placed = applyMatchCommand(match, { type: 'place-card', seat: 'player', cardId: cinder, position }, catalog, () => 0);
    const renderChange = (before: SharedMatch, after: SharedMatch) => renderToStaticMarkup(
      <SharedCombatView match={after} dispatch={() => null}
        boardMotion={getCombatBoardMotion(after.combatLog.slice(before.combatLog.length))} />,
    );
    expect(renderChange(match, placed)).toContain(`rune-fade-in ${RUNE_FADE_MS}ms ease both`);

    const furnace = placed.sides.player.hand.find((id) => match.cards[id].definitionId === 'furnace')!;
    const consumed = applyMatchCommand(placed, { type: 'place-card', seat: 'player', cardId: furnace, position }, catalog, () => 0);
    const consumeHtml = renderChange(placed, consumed);
    expect(consumeHtml).toContain(`rune-fade-in ${RUNE_FADE_MS}ms ease both`);
    expect(consumeHtml).toContain(`rune-fade-out ${RUNE_FADE_MS}ms ease 0ms both`);

    const opponentTurn = applyMatchCommand(placed, { type: 'end-turn', seat: 'player' }, catalog, () => 0);
    const thunderclap = opponentTurn.sides.opponent.hand.find((id) => match.cards[id].definitionId === 'thunderclap')!;
    const destroyed = applyMatchCommand(opponentTurn, {
      type: 'place-card', seat: 'opponent', cardId: thunderclap, position: { row: 0, column: 1 },
    }, catalog, () => 0);
    const destroyHtml = renderChange(opponentTurn, destroyed);
    expect(destroyHtml).toContain(`rune-fade-in ${RUNE_FADE_MS}ms ease both`);
    expect(destroyHtml).toContain(`rune-fade-out ${RUNE_FADE_MS}ms ease ${RUNE_FADE_MS}ms both`);
  });

  it('keeps both effect boxes below the art and lists Consume before Cast', () => {
    const { match } = createCombatPreviewStore('frost-wind').getState();
    const html = renderCombat(match);
    const icebound = html.match(/Icebound<\/span>.*?<\/button>/)?.[0];
    expect(icebound).toMatch(/shared-rune-card__artwork"><img[^>]*\/><\/span><span class="shared-rune-card__effects"><span><strong>Consume<\/strong> a friendly Frost rune\./);
    expect(icebound).toContain('<span class="shared-rune-card__effects shared-rune-card__effects--passive"></span>');

    const { match: fireMatch } = createCombatPreviewStore().getState();
    const fireHand = renderCombat(fireMatch);
    const furnace = fireHand.match(/Furnace<\/span>.*?<\/button>/)?.[0];
    expect(furnace).toMatch(/shared-rune-card__effects"><span><strong>Consume<\/strong>[^<]+<\/span><span><strong>Cast<\/strong> Take 2 damage\./);
    expect(fireHand.match(/Cinder<\/span>.*?<\/button>/)?.[0]).toContain('<span class="shared-rune-card__effects"></span>');
  });

  it('highlights eligible Destroy targets and disables End Turn until the choice resolves', () => {
    const store = createCombatPreviewStore();
    const { match, dispatch } = store.getState();
    const catalog = STARTER_COMBAT_CATALOG;
    dispatch({ type: 'place-card', seat: 'player', cardId: match.sides.player.hand[0], position: { row: 0, column: 0 } });
    dispatch({ type: 'end-turn', seat: 'player' });
    dispatch({ type: 'end-turn', seat: 'player' });
    const current = store.getState().match;
    const scorch = current.sides.player.hand.find((id) => current.cards[id].definitionId === 'scorch')!;
    const [position] = getLegalPlacementPositions(current, 'player', scorch, catalog);
    dispatch({ type: 'place-card', seat: 'player', cardId: scorch, position });
    const pending = store.getState().match;
    const targets = getPendingTargetPositions(pending, catalog);

    const html = renderCombat(pending);
    expect(html).toContain('Select 1 rune to destroy.');
    expect(targets.length).toBeGreaterThan(0);
    expect(html.match(/aria-label="Destroy at row \d+, column \d+"/g)).toHaveLength(targets.length);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>End Turn<\/button>/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Draw · 1 Focus<\/button>/);

    dispatch({ type: 'select-target', seat: 'player', position: targets[0] });
    const resolved = renderCombat(store.getState().match);
    expect(resolved).not.toContain('Select 1 rune to destroy.');
    expect(resolved).toContain('was destroyed by Scorch.');
    expect(resolved).toContain('title="End turn"');
  });

  it('shows when paid Draw will discard and leaves End Turn available at zero Focus', () => {
    const store = createCombatPreviewStore();
    const { dispatch } = store.getState();
    dispatch({ type: 'draw-card', seat: 'player' });
    const fullHand = renderCombat(store.getState().match);
    expect(fullHand).toMatch(/<button(?![^>]*disabled="")[^>]*>Draw to Discard · 1 Focus<\/button>/);
    expect(fullHand).toContain('Arcane Apprentice drew 1 rune.');

    for (let draws = 0; draws < 4; draws += 1) dispatch({ type: 'draw-card', seat: 'player' });
    const spent = renderCombat(store.getState().match);
    expect(spent).toContain('0 Focus');
    expect(spent).toMatch(/<button[^>]*disabled=""[^>]*>Draw to Discard · 1 Focus<\/button>/);
    expect(spent).toContain('title="End turn"');
  });
});
