import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SharedAdventureView } from '../features/gameplay/components/SharedAdventureView';
import { SharedCombatView } from '../features/gameplay/components/SharedCombatView';
import { SharedRuneCard } from '../features/gameplay/components/SharedRuneCard';
import { getCombatBoardMotion, RUNE_FADE_MS, RUNE_TRAVEL_MS } from '../features/gameplay/components/combatBoardMotion';
import { createCombatPreviewStore } from '../state/stores/combatPreviewStore';
import { advanceAdventure, createAdventureSession } from '../utils/adventureSession';
import { saveSoloState } from '../utils/soloPersistence';
import { applyMatchCommand, createSharedMatch } from '../utils/sharedCombat';
import { createStarterRoster, STARTER_COMBAT_CATALOG } from '../utils/sharedCombatCatalog';
import { getPendingTargetPositions } from '../utils/sharedCombatEffects';
import type { SharedMatch } from '../types/sharedCombat';
import { SoloStartScreen } from './SoloStartScreen';

const destroyTargetingCatalog = { ...STARTER_COMBAT_CATALOG, cards: { ...STARTER_COMBAT_CATALOG.cards, thunderclap: {
  ...STARTER_COMBAT_CATALOG.cards.thunderclap,
  cast: { type: 'destroy', selection: 'manual', count: 1, filter: { adjacent: true, maxPower: { value: 3, inclusive: true } } },
} } } as const;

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
    const initialDraft = advanceAdventure(session, { type: 'travel', target: { kind: 'road', tileKey: '0,0', roadId: 'right-75' } });
    let draftSession = advanceAdventure(initialDraft, { type: 'pick', disciplineId: 'fire' });
    const draft = render(draftSession);
    expect(draft).toContain('aria-label="Discipline Draft"');
    expect(draft).not.toContain('<h1');
    expect(draft).toMatch(/data-owner="player" aria-label="Fire · Your pick"/);
    expect(draft).toMatch(/data-owner="opponent" aria-label="Frost · Goblin’s pick"/);
    expect(draft).not.toMatch(/discipline-draft__status">(?:Your pick|Goblin’s pick)/);
    expect(draft.match(/class="discipline-draft__slot combat-slate-socket"/g)).toHaveLength(6);
    expect(draft).not.toMatch(/Shared board|Start Match|Cinder|1 \/ 3 picked/);
    for (const disciplineId of ['wind', 'lightning']) {
      draftSession = advanceAdventure(draftSession, { type: 'pick', disciplineId });
    }
    const complete = render(draftSession);
    expect(complete).toContain('Start Match');
    expect(complete).not.toContain('Empty draft slot');
    expect(render(advanceAdventure(draftSession, { type: 'start-match' }))).toContain('Shared board');
  });

  it('renders square artwork, ownership, Power, and Shield while keeping undrawn identities private', () => {
    const store = createCombatPreviewStore();
    const { match, dispatch } = store.getState();
    const opening = renderCombat(match);
    expect(opening).toContain('--board-columns:4;--board-rows:4');
    expect(opening.match(/<tr>/g)).toHaveLength(4);
    expect(opening.match(/aria-label="Empty square"/g)).toHaveLength(16);
    expect(opening).toContain('5 runes in hand');
    expect(opening).toMatch(/>DRAW <span class="combat-stat-badge combat-stat-badge--focus font-pixel">1<span class="sr-only"> focus<\/span>/);
    expect(opening).not.toContain('Rimeguard');
    expect(opening).not.toContain('Round 1 / 40');
    expect(opening).not.toContain('combat-board__rune');
    expect(opening.match(/Cinder<\/span>.*?<\/button>/)?.[0]).not.toContain('combat-stat-badge--shield');
    expect(opening).toMatch(/aria-label="Player".*aria-label="Shared board".*aria-label="Opponent"/);
    expect(opening).toMatch(/<\/section><div class="combat-actions">.*>DRAW .*End Turn<\/button>.*aria-label="Shared board"/);
    const playerPanel = opening.match(/<section aria-label="Player".*?<\/section>/)?.[0];
    const opponentPanel = opening.match(/<section aria-label="Opponent".*?<\/section>/)?.[0];
    const opponentHand = opening.match(/<ul aria-label="Opponent hand".*?<\/ul>/)?.[0];
    expect(opponentHand?.match(/shared-rune-card--back/g)).toHaveLength(5);
    expect(opponentHand).not.toContain('data-discipline');
    expect(playerPanel).toMatch(/wizard\.png.*<h2[^>]*>Arcane Apprentice<\/h2>.*<dl/);
    expect(opponentPanel).toMatch(/goblin\.png.*<h2[^>]*>Goblin<\/h2>.*<dl/);
    expect(playerPanel).toMatch(/data-stat="health".*data-stat="power".*data-stat="focus".*data-stat="shield"/);
    expect(playerPanel).toMatch(/<dt class="sr-only">Health<\/dt><dd><span class="sr-only">75<\/span>/);
    expect(opponentPanel).toMatch(/>Focus<\/dt><dd><span class="sr-only" aria-live="polite">5<\/span>/);
    expect(playerPanel).not.toContain('Fire · Wind · Life');
    expect(opponentPanel).not.toContain('Frost · Void · Lightning');

    dispatch({ type: 'place-card', seat: 'player', cardId: match.sides.player.hand[0], position: { row: 0, column: 0 } });
    dispatch({ type: 'end-turn', seat: 'player' });
    const html = renderCombat(store.getState().match);
    const playerCell = html.match(/<td aria-label="Player rune, Cinder, 4 Power".*?<\/td>/)?.[0];
    const opponentCell = html.match(/<td aria-label="Opponent rune, Rimeguard, 4 Power, 8 Shield".*?<\/td>/)?.[0];
    expect(playerCell).toContain('data-owner="player"');
    expect(playerCell).toContain('tabindex="0"');
    expect(playerCell).toContain('alt="Cinder"');
    expect(playerCell).toMatch(/combat-stat-badge--power[^>]*>4<span/);
    expect(playerCell).not.toContain('combat-stat-badge--shield');
    expect(opponentCell).toContain('data-owner="opponent"');
    expect(opponentCell).toContain('alt="Rimeguard"');
    expect(opponentCell).toMatch(/combat-stat-badge--power[^>]*>4<span/);
    expect(opponentCell).toMatch(/combat-stat-badge--shield[^>]*>8<span/);
    expect(html.match(/shared-rune-card--back/g)).toHaveLength(4);
    expect(html.match(/<section aria-label="Player".*?<\/section>/)?.[0]).toMatch(/>Power<\/dt><dd><span class="sr-only">4<\/span>/);
    expect(html.match(/<section aria-label="Opponent".*?<\/section>/)?.[0]).toMatch(/>Shield<\/dt><dd><span class="sr-only">16<\/span>/);

    const attacked = renderCombat(applyMatchCommand(
      store.getState().match, { type: 'end-turn', seat: 'player' }, STARTER_COMBAT_CATALOG, () => 0,
    ));
    expect(attacked).toContain('Attacked Goblin with 4 Power.');
    expect(attacked).toContain('Rimeguard (R1 C2) absorbed 4 damage');
    expect(attacked.match(/<section aria-label="Opponent".*?<\/section>/)?.[0]).toMatch(/>Shield<\/dt><dd><span class="sr-only">12<\/span>/);
  });

  it('renders the placed rune and removal layers with the appropriate fade timing', () => {
    const catalog = destroyTargetingCatalog;
    const match = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['fire', 'life', 'wind'] },
      opponent: { roster: createStarterRoster('Goblin', 18), draftedDisciplines: ['lightning', 'frost', 'void'] },
    }, catalog, () => 0.99, { openingHandSize: 15, handLimit: 15 });
    const position = { row: 0, column: 0 };
    const cinder = match.sides.player.hand.find((id) => match.cards[id].definitionId === 'cinder')!;
    const placed = applyMatchCommand(match, { type: 'place-card', seat: 'player', cardId: cinder, position }, catalog, () => 0);
    const getOrigin = vi.fn(() => ({ left: 10, top: 20, width: 40, height: 40 }));
    const renderChange = (before: SharedMatch, after: SharedMatch) => renderToStaticMarkup(
      <SharedCombatView match={after} dispatch={() => null}
        boardMotion={getCombatBoardMotion(before, after, getOrigin)} />,
    );
    const placement = renderChange(match, placed);
    expect(placement).toContain('combat-board__flying-artwork');
    expect(placement).toContain(`rune-fade-in ${RUNE_FADE_MS}ms ease ${RUNE_TRAVEL_MS}ms both`);
    expect(getOrigin).toHaveBeenLastCalledWith('player', match.sides.player.hand.indexOf(cinder));

    const furnace = placed.sides.player.hand.find((id) => match.cards[id].definitionId === 'furnace')!;
    const consumed = applyMatchCommand(placed, { type: 'place-card', seat: 'player', cardId: furnace, position }, catalog, () => 0);
    const consumeHtml = renderChange(placed, consumed);
    expect(consumeHtml).toContain(`rune-fade-in ${RUNE_FADE_MS}ms ease ${RUNE_TRAVEL_MS}ms both`);
    expect(consumeHtml).toContain(`rune-fade-out ${RUNE_FADE_MS}ms ease ${RUNE_TRAVEL_MS}ms both`);

    const sprout = match.sides.player.hand.find((id) => match.cards[id].definitionId === 'sprout')!;
    const withTarget = applyMatchCommand(match, { type: 'place-card', seat: 'player', cardId: sprout, position }, catalog, () => 0);
    const opponentTurn = applyMatchCommand(withTarget, { type: 'end-turn', seat: 'player' }, catalog, () => 0);
    const thunderclap = opponentTurn.sides.opponent.hand.find((id) => match.cards[id].definitionId === 'thunderclap')!;
    const pending = applyMatchCommand(opponentTurn, {
      type: 'place-card', seat: 'opponent', cardId: thunderclap, position: { row: 0, column: 1 },
    }, catalog, () => 0);
    expect(renderChange(opponentTurn, pending)).toContain('combat-board__flying-artwork');
    expect(getOrigin).toHaveBeenLastCalledWith('opponent', opponentTurn.sides.opponent.hand.indexOf(thunderclap));
    const destroyed = applyMatchCommand(pending, { type: 'select-target', seat: 'opponent', position }, catalog, () => 0);
    expect(renderChange(pending, destroyed)).toContain(`rune-fade-out ${RUNE_FADE_MS}ms ease 0ms both`);
  });

  it('spends the committed Power against Shield before Health during attack playback', () => {
    const catalog = STARTER_COMBAT_CATALOG;
    const opening = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['fire', 'life', 'wind'] },
      opponent: { roster: createStarterRoster('Goblin', 18), draftedDisciplines: ['lightning', 'frost', 'void'] },
    }, catalog, () => 0.99, { firstSeat: 'opponent', openingHandSize: 15, handLimit: 15 });
    const rimeguard = opening.sides.opponent.hand.find((id) => opening.cards[id].definitionId === 'rimeguard')!;
    const defended = applyMatchCommand(opening, {
      type: 'place-card', seat: 'opponent', cardId: rimeguard, position: { row: 0, column: 0 },
    }, catalog, () => 0);
    let ready = applyMatchCommand(defended, { type: 'end-turn', seat: 'opponent' }, catalog, () => 0);
    expect(getCombatBoardMotion(defended, ready)).toBeNull();

    const attackers = ['cinder', 'scorch'].map((definitionId) => ready.sides.player.hand.find((id) => ready.cards[id].definitionId === definitionId)!);
    for (const [index, cardId] of attackers.entries()) {
      ready = applyMatchCommand(ready, {
        type: 'place-card', seat: 'player', cardId, position: { row: 1, column: index },
      }, catalog, () => 0);
    }
    const attacked = applyMatchCommand(ready, { type: 'end-turn', seat: 'player' }, catalog, () => 0);
    const motion = getCombatBoardMotion(ready, attacked);
    expect(motion?.attack).toMatchObject({
      attacker: 'player',
      defender: 'opponent',
      power: { from: 9, to: 0, delay: 0 },
      shield: { from: 8, to: 0, delay: 0 },
      health: { from: 18, to: 17, delay: motion?.attack?.shield.duration },
    });
    expect(motion?.attack?.shield.duration).toBeGreaterThan(0);
    expect(motion?.duration).toBeGreaterThan(motion?.attack?.power.duration ?? 0);
    expect(renderCombat(attacked)).toMatch(/>Power<\/dt><dd><span class="sr-only">9<\/span>/);
  });

  it('keeps the Consume and passive effect boxes below the art', () => {
    const { match } = createCombatPreviewStore('frost-wind').getState();
    const html = renderCombat(match);
    const icebound = html.match(/Icebound<\/span>.*?<\/button>/)?.[0];
    expect(html).toMatch(/shared-rune-card__header"><span[^>]*>Icebound<\/span><span[^>]*combat-stat-badge--power[^>]*>4.*?combat-stat-badge--shield[^>]*>8.*?shared-rune-card__artwork/);
    expect(icebound).toMatch(/shared-rune-card__artwork"><img[^>]*\/><\/span><span class="shared-rune-card__effects"><span><strong>Consume:<\/strong> allied rune/);
    expect(icebound).toContain('<span class="shared-rune-card__effects shared-rune-card__effects--passive"></span>');

    const { match: fireMatch } = createCombatPreviewStore().getState();
    const fireHand = renderCombat(fireMatch);
    const furnace = fireHand.match(/Furnace<\/span>.*?<\/button>/)?.[0];
    expect(furnace).toMatch(/shared-rune-card__effects"><span><strong>Consume:<\/strong> any rune<\/span><span>Take its Power as damage<\/span><\/span>/);
    expect(furnace).toContain('<span class="shared-rune-card__effects shared-rune-card__effects--passive"></span>');
    expect(fireHand.match(/Cinder<\/span>.*?<\/button>/)?.[0]).toContain('<span class="shared-rune-card__effects"></span>');
  });

  it('uses Focus badges for gains and losses and shortens passive timings', () => {
    const gust = STARTER_COMBAT_CATALOG.cards.gust;
    const card = {
      ...gust,
      passive: { trigger: 'end-turn', effect: { type: 'change-focus', target: 'opponent', amount: -2 } },
    } as const;
    const html = renderToStaticMarkup(<SharedRuneCard card={card} size="compact" />);
    expect(html).toMatch(/shared-rune-card__focus-effect">Gain\s+<span class="[^"]*combat-stat-badge--focus[^"]*">1<span class="sr-only"> focus/);
    expect(html).toMatch(/<strong>End:<\/strong> <span class="shared-rune-card__focus-effect">Opponent loses\s+<span class="[^"]*combat-stat-badge--focus[^"]*">2<span class="sr-only"> focus/);
  });

  it('highlights eligible Destroy targets and disables End Turn until the choice resolves', () => {
    const catalog = destroyTargetingCatalog;
    let match = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['lightning', 'void', 'wind'] },
      opponent: { roster: createStarterRoster('Goblin', 18), draftedDisciplines: ['fire', 'frost', 'life'] },
    }, catalog, () => 0.99, { firstSeat: 'opponent', openingHandSize: 15, handLimit: 15 });
    const play = (definitionId: string, row: number, column: number) => {
      const seat = match.activeSeat;
      const cardId = match.sides[seat].hand.find((id) => match.cards[id].definitionId === definitionId)!;
      match = applyMatchCommand(match, { type: 'place-card', seat, cardId, position: { row, column } }, catalog, () => 0);
    };
    play('sprout', 0, 2);
    play('rimeguard', 1, 1);
    match = applyMatchCommand(match, { type: 'end-turn', seat: 'opponent' }, catalog, () => 0);
    play('spark', 0, 0);
    play('thunderclap', 0, 1);
    const pending = match;
    const targets = getPendingTargetPositions(pending, catalog);

    const html = renderCombat(pending);
    expect(html).toMatch(/class="combat-messages"><div[^>]*role="status"[^>]*>Select 1 rune to destroy\.<\/div>/);
    expect(targets).toEqual([{ row: 0, column: 0 }, { row: 0, column: 2 }]);
    expect(html.match(/aria-label="Destroy at row \d+, column \d+"/g)).toHaveLength(targets.length);
    expect(html.match(/<table.*?<\/table>/)?.[0]).not.toContain('tabindex="0"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>End Turn<\/button>/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>DRAW /);

    const choice = applyMatchCommand(pending, { type: 'select-target', seat: 'player', position: targets[0] }, catalog, () => 0);
    const resolved = renderCombat(choice);
    expect(resolved).not.toContain('Select 1 rune to destroy.');
    expect(resolved).toContain('Spark (R1 C1) was destroyed by Thunderclap.');
    expect(resolved).toContain('triggered Overload.');
    expect(choice.board[0][1]?.power).toBe(4);
    expect(choice.board[0][2]).not.toBeNull();
    expect(resolved).toContain('title="End turn"');
  });

  it('shows when paid Draw will discard and leaves End Turn available at zero Focus', () => {
    const store = createCombatPreviewStore();
    const { dispatch } = store.getState();
    dispatch({ type: 'draw-card', seat: 'player' });
    const fullHand = renderCombat(store.getState().match);
    expect(fullHand).toMatch(/<button(?![^>]*disabled="")[^>]*aria-describedby="([^"]+)"[^>]*>DRAW .*?<\/button>.*class="combat-messages"><p id="\1"[^>]*>Draw goes to discard<\/p>/);
    expect(fullHand).toContain('Arcane Apprentice drew 1 rune.');

    for (let draws = 0; draws < 4; draws += 1) dispatch({ type: 'draw-card', seat: 'player' });
    const spent = renderCombat(store.getState().match);
    expect(spent).toMatch(/>Focus<\/dt><dd><span class="sr-only" aria-live="polite">0<\/span>/);
    expect(spent).toMatch(/<button[^>]*disabled=""[^>]*>DRAW /);
    expect(spent).toContain('title="End turn"');
  });
});
