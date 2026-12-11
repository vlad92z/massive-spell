import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SharedAdventureView } from '../features/gameplay/components/SharedAdventureView';
import { SharedCombatView } from '../features/gameplay/components/SharedCombatView';
import { SharedRuneCard } from '../features/gameplay/components/SharedRuneCard';
import { END_TURN_EFFECT_PAUSE_MS, END_TURN_FLASH_MS, getCombatBoardMotion, LIFE_REACH_MS, LIGHTNING_REACH_MS, PILE_TRANSFER_MS, RUNE_FADE_MS, RUNE_MIST_MS, RUNE_RETURN_MS, RUNE_TRAVEL_MS, type CombatBoardMotion } from '../features/gameplay/components/combatBoardMotion';
import { createCombatPreviewStore } from '../state/stores/combatPreviewStore';
import { advanceAdventure, createAdventureSession } from '../utils/adventureSession';
import { saveSoloState } from '../utils/soloPersistence';
import { applyMatchCommand, createSharedMatch } from '../utils/sharedCombat';
import { createStarterRoster, STARTER_COMBAT_CATALOG } from '../utils/sharedCombatCatalog';
import { getPendingTargetPositions } from '../utils/sharedCombatEffects';
import type { BoardPosition, MatchSeat, SharedMatch } from '../types/sharedCombat';
import { SoloStartScreen } from './SoloStartScreen';

const effectCatalog = { ...STARTER_COMBAT_CATALOG, cards: { ...STARTER_COMBAT_CATALOG.cards,
  gust: { ...STARTER_COMBAT_CATALOG.cards.gust, consume: { owner: 'friendly' } },
  spark: { ...STARTER_COMBAT_CATALOG.cards.spark,
    cast: { type: 'destroy', selection: 'manual', count: 1, filter: { adjacent: true, maxPower: { value: 3, inclusive: true } } } },
  rimeguard: { ...STARTER_COMBAT_CATALOG.cards.rimeguard, power: 4 },
  'void-shard': { ...STARTER_COMBAT_CATALOG.cards['void-shard'], power: 3,
    passive: { trigger: 'overload', effect: { type: 'heal', amount: 1 } } },
} } as const;

function renderSoloRoute(path = '/solo') {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><SoloStartScreen /></MemoryRouter>);
}

function renderCombat(match: SharedMatch, boardMotion?: CombatBoardMotion | null) {
  return renderToStaticMarkup(<SharedCombatView match={match} dispatch={() => null} boardMotion={boardMotion} />);
}

function playStarterRune(match: SharedMatch, seat: MatchSeat, definitionId: string, position: BoardPosition) {
  const cardId = match.sides[seat].hand.find((id) => match.cards[id].definitionId === definitionId)!;
  return applyMatchCommand(match, { type: 'place-card', seat, cardId, position }, STARTER_COMBAT_CATALOG, () => 0);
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
    expect(draft.match(/class="discipline-draft__image"/g)).toHaveLength(8);
    expect(draft).not.toMatch(/Shared board|Start Match|Firebolt|1 \/ 3 picked/);
    for (const disciplineId of ['wind', 'lightning']) {
      draftSession = advanceAdventure(draftSession, { type: 'pick', disciplineId });
    }
    const complete = render(draftSession);
    expect(complete).toContain('>Start</button>');
    expect(complete).not.toContain('Empty draft slot');
    const combat = render(advanceAdventure(draftSession, { type: 'start-match' }));
    for (const phase of [complete, combat]) {
      expect(phase).toMatch(/class="combat-field"><div class="combat-sidebar combat-player">.*class="combat-sidebar combat-opponent"/);
      expect(phase).toContain('<footer class="combat-footer">');
    }
    expect(complete.match(/class="discipline-draft__picks"/g)).toHaveLength(2);
    expect(complete).not.toContain('class="combat-actions"');
    expect(combat).toContain('Shared board');
    expect(combat).not.toContain('class="discipline-draft__picks"');
    expect(combat.match(/class="combatant-panel__counters"/g)).toHaveLength(2);
    expect(combat).toMatch(/class="combatant-panel__counters".*<\/dl><\/section><div class="combat-actions">.*>DRAW .*End Turn<\/button>/);
  });

  it('renders rune and side stats while keeping undrawn identities private', () => {
    const store = createCombatPreviewStore();
    const { match, dispatch } = store.getState();
    const opening = renderCombat(match);
    expect(opening).toContain('--board-columns:4;--board-rows:4');
    expect(opening.match(/<tr>/g)).toHaveLength(4);
    expect(opening.match(/aria-label="Empty square"/g)).toHaveLength(16);
    expect(opening).toContain('5 runes in hand');
    expect(opening).toMatch(/>DRAW <span class="combat-stat-badge combat-stat-badge--focus font-pixel">1<span class="sr-only"> focus<\/span>/);
    expect(opening).not.toContain('Ice Block');
    expect(opening).not.toContain('Round 1 / 40');
    expect(opening).not.toContain('combat-board__rune');
    expect(opening).toMatch(/combat-stat-badge--shield[^>]*>0<span class="sr-only"> shield<\/span><\/span><span[^>]*>Firebolt/);
    expect(opening).toMatch(/aria-label="Player".*aria-label="Shared board".*aria-label="Opponent"/);
    expect(opening).toMatch(/<\/section><div class="combat-actions">.*>DRAW .*End Turn<\/button>.*aria-label="Shared board"/);
    const playerPanel = opening.match(/<section aria-label="Player".*?<\/section>/)?.[0];
    const opponentPanel = opening.match(/<section aria-label="Opponent".*?<\/section>/)?.[0];
    const opponentHand = opening.match(/<ul aria-label="Opponent hand".*?<\/ul>/)?.[0];
    expect(opponentHand?.match(/shared-rune-card--back/g)).toHaveLength(5);
    expect(opponentHand).not.toContain('data-discipline');
    expect(playerPanel).toMatch(/wizard\.jpg.*<h2[^>]*>Arcane Apprentice<\/h2>.*<dl/);
    expect(opponentPanel).toMatch(/goblin\.jpg.*<h2[^>]*>Goblin<\/h2>.*<dl/);
    expect(playerPanel).toMatch(/data-stat="health".*data-stat="shield".*data-stat="power".*data-stat="focus"/);
    expect(playerPanel).toMatch(/<dt class="sr-only">Health<\/dt><dd><span class="sr-only">75<\/span>/);
    expect(opponentPanel).toMatch(/>Focus<\/dt><dd><span class="sr-only" aria-live="polite">6<\/span>/);
    expect(playerPanel).not.toContain('Fire · Wind · Life');
    expect(opponentPanel).not.toContain('Frost · Void · Lightning');

    dispatch({ type: 'place-card', seat: 'player', cardId: match.sides.player.hand[0], position: { row: 0, column: 0 } });
    dispatch({ type: 'end-turn', seat: 'player' });
    const afterOpponent = store.getState().match;
    const defended = afterOpponent;
    const html = renderCombat(defended);
    const playerCell = html.match(/<td aria-label="Player rune, Firebolt, 5 Power, 0 Shield".*?<\/td>/)?.[0];
    const opponentCell = html.match(/<td aria-label="Opponent rune, Ice Block, 2 Power, 3 Shield".*?<\/td>/)?.[0];
    expect(playerCell).toContain('data-owner="player"');
    expect(playerCell).toContain('tabindex="0"');
    expect(playerCell).toMatch(/combat-rune-artwork" data-owner="player" role="img" aria-label="Firebolt".*firebolt\.jpg.*combat-rune-artwork__symbol/);
    expect(playerCell).toMatch(/combat-stat-badge--power[^>]*>5<span/);
    expect(playerCell).toMatch(/combat-stat-badge--shield[^>]*>0<span/);
    expect(opponentCell).toContain('data-owner="opponent"');
    expect(opponentCell).toMatch(/combat-rune-artwork" data-owner="opponent" role="img" aria-label="Ice Block".*ice-block\.jpg.*combat-rune-artwork__symbol/);
    expect(opponentCell).toMatch(/combat-stat-badge--power[^>]*>2<span/);
    expect(opponentCell).toMatch(/combat-stat-badge--shield[^>]*>3<span/);
    expect(html.match(/shared-rune-card--back/g)).toHaveLength(3);
    expect(html.match(/<section aria-label="Player".*?<\/section>/)?.[0]).toMatch(/>Power<\/dt><dd><span class="sr-only">5<\/span>/);
    expect(html.match(/<section aria-label="Opponent".*?<\/section>/)?.[0]).toMatch(/>Shield<\/dt><dd><span class="sr-only">4<\/span>/);

    const attacked = renderCombat(applyMatchCommand(
      defended, { type: 'end-turn', seat: 'player' }, STARTER_COMBAT_CATALOG, () => 0,
    ));
    expect(attacked).toContain('Attacked Goblin with 5 Power.');
    expect(attacked).toContain('Goblin blocked 4 damage with Shield');
    expect(attacked.match(/<section aria-label="Opponent".*?<\/section>/)?.[0]).toMatch(/>Shield<\/dt><dd><span class="sr-only">4<\/span>/);
  });

  it('renders the placed rune and removal layers with the appropriate fade timing', () => {
    const catalog = effectCatalog;
    const match = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['fire', 'life', 'wind'] },
      opponent: { roster: createStarterRoster('Goblin', 18), draftedDisciplines: ['lightning', 'frost', 'void'] },
    }, catalog, () => 0.99, { openingHandSize: 15, handLimit: 15, firstTurnFocus: 9 });
    const position = { row: 0, column: 0 };
    const cinder = match.sides.player.hand.find((id) => match.cards[id].definitionId === 'cinder')!;
    const placed = applyMatchCommand(match, { type: 'place-card', seat: 'player', cardId: cinder, position }, catalog, () => 0);
    const getOrigin = vi.fn(() => ({ left: 10, top: 20, width: 40, height: 40 }));
    const renderChange = (before: SharedMatch, after: SharedMatch) => renderToStaticMarkup(
      <SharedCombatView match={after} dispatch={() => null}
        boardMotion={getCombatBoardMotion(before, after, getOrigin)} />,
    );
    const placement = renderChange(match, placed);
    expect(placement).toContain('data-projectile="fire" aria-hidden="true"><span class="combat-fireball" data-discipline="fire">');
    expect(placement).toContain(`rune-fade-in ${RUNE_FADE_MS}ms ease ${RUNE_TRAVEL_MS}ms both`);
    expect(getOrigin).toHaveBeenLastCalledWith('player', match.sides.player.hand.indexOf(cinder));

    const gust = placed.sides.player.hand.find((id) => match.cards[id].definitionId === 'gust')!;
    const consumed = applyMatchCommand(placed, { type: 'place-card', seat: 'player', cardId: gust, position }, catalog, () => 0);
    const consumeHtml = renderChange(placed, consumed);
    expect(consumeHtml).toContain('data-projectile="wind" aria-hidden="true"><span class="combat-wind-projectile"');
    expect(consumeHtml).toContain(`rune-fade-in ${RUNE_FADE_MS}ms ease ${RUNE_TRAVEL_MS}ms both`);
    expect(consumeHtml).toContain(`rune-fade-out ${RUNE_FADE_MS}ms ease ${RUNE_TRAVEL_MS}ms both`);

    const sprout = match.sides.player.hand.find((id) => match.cards[id].definitionId === 'sprout')!;
    const withTarget = applyMatchCommand(match, { type: 'place-card', seat: 'player', cardId: sprout, position }, catalog, () => 0);
    expect(renderChange(match, withTarget)).toContain('class="combat-rune-mist" data-discipline="life"');
    const opponentTurn = applyMatchCommand(withTarget, { type: 'end-turn', seat: 'player' }, catalog, () => 0);
    const thunderStrike = opponentTurn.sides.opponent.hand.find((id) => match.cards[id].definitionId === 'lightning-shatter')!;
    const sourceSquare = { row: 0, column: 1 };
    const pending = applyMatchCommand(opponentTurn, {
      type: 'place-card', seat: 'opponent', cardId: thunderStrike, position: sourceSquare,
    }, catalog, () => 0);
    const lightningPlay = getCombatBoardMotion(opponentTurn, pending, getOrigin);
    expect(getOrigin).toHaveBeenLastCalledWith('opponent', opponentTurn.sides.opponent.hand.indexOf(thunderStrike));
    expect(lightningPlay).toMatchObject({ landingDelay: LIGHTNING_REACH_MS, lightningArcs: [
      { from: { bounds: { left: 10, top: 20, width: 40, height: 40 } }, to: sourceSquare, delay: 0 },
    ] });
    const placementHtml = renderCombat(pending, lightningPlay);
    expect(placementHtml).toContain('class="combat-lightning-arc"');
    expect(placementHtml).not.toContain('combat-board__flying-artwork');
    const destroyed = applyMatchCommand(pending, { type: 'select-target', seat: 'opponent', position }, catalog, () => 0);
    const lightningDestroy = getCombatBoardMotion(pending, destroyed);
    expect(lightningDestroy?.lightningArcs).toMatchObject([{ from: { position: sourceSquare }, to: position, delay: 0 }]);
    const nonVoidDestruction = renderCombat(destroyed, lightningDestroy);
    expect(nonVoidDestruction).toContain(`rune-fade-out ${RUNE_FADE_MS}ms ease ${LIGHTNING_REACH_MS}ms both`);
    expect(nonVoidDestruction).toContain('class="combat-lightning-arc"');
    expect(nonVoidDestruction).not.toContain('combat-rune-mist');
  });

  it('arcs from the consumed Short Circuit to every rune destroyed by its Overload', () => {
    const catalog = STARTER_COMBAT_CATALOG;
    const opening = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['fire', 'lightning', 'wind'] },
      opponent: { roster: createStarterRoster('Goblin', 75), draftedDisciplines: ['frost', 'life', 'void'] },
    }, catalog, () => 0.99, { openingHandSize: 15, handLimit: 15, firstTurnFocus: 12 });
    const source = { row: 1, column: 1 };
    const firstTarget = { row: 0, column: 2 };
    const secondTarget = { row: 2, column: 1 };
    const circuit = playStarterRune(opening, 'player', 'circuit', source);
    const withSpark = playStarterRune(circuit, 'player', 'spark', firstTarget);
    const before = playStarterRune(withSpark, 'player', 'gust', secondTarget);
    const after = playStarterRune(before, 'player', 'burn', source);
    const motion = getCombatBoardMotion(before, after, () => ({ left: 10, top: 20, width: 40, height: 40 }));
    const startsAt = RUNE_TRAVEL_MS + RUNE_FADE_MS;
    expect(motion?.lightningArcs).toMatchObject([
      { from: { position: source }, to: firstTarget, delay: startsAt },
      { from: { position: source }, to: secondTarget, delay: startsAt },
    ]);
    expect(motion?.duration).toBe(startsAt + LIGHTNING_REACH_MS + RUNE_FADE_MS);
    expect(renderCombat(after, motion).match(/class="combat-lightning-arc"/g)).toHaveLength(2);
  });

  it('flashes the Power Source symbol yellow when its end-turn effect gives it Power', () => {
    const catalog = STARTER_COMBAT_CATALOG;
    const opening = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['fire', 'lightning', 'wind'] },
      opponent: { roster: createStarterRoster('Goblin', 75), draftedDisciplines: ['frost', 'life', 'void'] },
    }, catalog, () => 0.99, { openingHandSize: 15, handLimit: 15 });
    const at = { row: 0, column: 0 };
    const before = playStarterRune(opening, 'player', 'charge', at);
    expect(getCombatBoardMotion(opening, before)?.runePulses).toHaveLength(0);
    const after = applyMatchCommand(before, { type: 'end-turn', seat: 'player' }, catalog, () => 0);
    const motion = getCombatBoardMotion(before, after);
    expect(motion?.runePulses).toMatchObject([{ cardId: before.board[0][0]?.cardId, tone: 'lightning', delay: 0 }]);
    const html = renderCombat(after, motion);
    expect(html.match(/<td aria-label="Player rune, Power Source, 3 Power, 0 Shield"[^]*?<\/td>/)?.[0])
      .toContain('combat-rune-artwork__pulse" data-tone="lightning"');
    expect(renderCombat(after)).not.toContain('combat-rune-artwork__pulse');
  });

  it('launches the opponent fireball from the played card back to the chosen square', () => {
    const catalog = STARTER_COMBAT_CATALOG;
    const before = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['lightning', 'frost', 'void'] },
      opponent: { roster: createStarterRoster('Goblin', 75), draftedDisciplines: ['fire', 'life', 'wind'] },
    }, catalog, () => 0.99, { firstSeat: 'opponent', openingHandSize: 15, handLimit: 15 });
    const cardId = before.sides.opponent.hand.find((id) => before.cards[id].definitionId === 'cinder')!;
    const position = { row: 1, column: 3 };
    const after = applyMatchCommand(before, { type: 'place-card', seat: 'opponent', cardId, position }, catalog, () => 0);
    const origin = { left: 300, top: 80, width: 25, height: 35 };
    const getHandBounds = vi.fn(() => origin);
    const motion = getCombatBoardMotion(before, after, getHandBounds);
    expect(getHandBounds).toHaveBeenCalledWith('opponent', before.sides.opponent.hand.indexOf(cardId));
    expect(motion).toMatchObject({ origin, projectile: 'fire', placed: { position }, landingDelay: RUNE_TRAVEL_MS });
    const html = renderToStaticMarkup(<SharedCombatView match={after} dispatch={() => null} boardMotion={motion} />);
    expect(html).toContain('data-projectile="fire"');
    expect(html.match(/<ul aria-label="Opponent hand".*?<\/ul>/)?.[0]).not.toContain('data-discipline');
  });

  it('launches Frost as an icicle and pulses the Frost Armor and Ice Gorge symbols when they trigger', () => {
    const catalog = STARTER_COMBAT_CATALOG;
    const opening = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['frost', 'wind', 'life'] },
      opponent: { roster: createStarterRoster('Goblin', 75), draftedDisciplines: ['fire', 'lightning', 'void'] },
    }, catalog, () => 0.99, { openingHandSize: 15, handLimit: 15, firstTurnFocus: 9 });
    const gorgeSquare = { row: 0, column: 0 };
    const armorSquare = { row: 0, column: 1 };
    const placed = playStarterRune(opening, 'player', 'frost-blast', gorgeSquare);
    const getHandBounds = vi.fn(() => ({ left: 10, top: 20, width: 40, height: 40 }));
    const throwMotion = getCombatBoardMotion(opening, placed, getHandBounds);
    expect(throwMotion).toMatchObject({ projectile: 'frost', placed: { position: gorgeSquare }, runePulses: [] });
    expect(renderCombat(placed, throwMotion)).toContain('data-projectile="frost" aria-hidden="true"><span class="combat-icicle">');

    const before = playStarterRune(placed, 'player', 'ice-block', armorSquare);
    const guard = playStarterRune(before, 'player', 'rimeguard', { row: 0, column: 2 });
    const playMotion = getCombatBoardMotion(before, guard);
    expect(playMotion?.runePulses).toContainEqual(expect.objectContaining({ cardId: before.board[0][0]?.cardId, tone: 'frost' }));
    expect(renderCombat(guard, playMotion).match(/<td aria-label="Player rune, Ice Gorge,[^]*?<\/td>/)?.[0])
      .toContain('combat-rune-artwork__pulse');
    const after = applyMatchCommand(guard, { type: 'end-turn', seat: 'player' }, catalog, () => 0);
    const motion = getCombatBoardMotion(guard, after);
    expect(motion?.targetProjectiles).toMatchObject([
      { from: armorSquare, to: gorgeSquare, discipline: 'frost', delay: 0 },
      { from: armorSquare, to: { row: 0, column: 2 }, discipline: 'frost', delay: 0 },
    ]);
    expect(motion?.runePulses).toMatchObject([{ cardId: before.board[0][1]?.cardId, delay: 0 }]);
    const html = renderCombat(after, motion);
    const armor = html.match(/<td aria-label="Player rune, Frost Armor,[^]*?<\/td>/)?.[0];
    expect(armor).toContain(`combat-rune-artwork__pulse" data-tone="frost" aria-hidden="true" style="animation-delay:0ms;animation-duration:${END_TURN_FLASH_MS}ms"`);
    expect(renderCombat(after)).not.toContain('combat-rune-artwork__pulse');
  });

  it.each(['player', 'opponent', 'discard'] as const)('shows a Tempest return to %s after the wind hits', (destination) => {
    const catalog = STARTER_COMBAT_CATALOG;
    const owner = destination === 'player' ? 'player' : 'opponent';
    const opening = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['frost', 'wind', 'life'] },
      opponent: { roster: createStarterRoster('Goblin', 75), draftedDisciplines: ['fire', 'lightning', 'void'] },
    }, catalog, () => 0.99, { firstSeat: owner, openingHandSize: 14, handLimit: 14, firstTurnFocus: 9 });
    const position = { row: 0, column: 0 };
    let beforeTempest = playStarterRune(opening, owner, owner === 'player' ? 'gust' : 'cinder', position);
    if (destination === 'discard') beforeTempest = applyMatchCommand(beforeTempest, { type: 'draw-card', seat: owner }, catalog, () => 0);
    if (owner === 'opponent') beforeTempest = applyMatchCommand(beforeTempest, { type: 'end-turn', seat: owner }, catalog, () => 0);
    const tempest = { row: 0, column: 1 };
    const pending = playStarterRune(beforeTempest, 'player', 'wind-shatter', tempest);
    const after = applyMatchCommand(pending, { type: 'select-target', seat: 'player', position }, catalog, () => 0);
    const motion = getCombatBoardMotion(pending, after);
    const discarded = destination === 'discard';
    expect(motion?.targetProjectiles).toMatchObject([{ from: tempest, to: position, discipline: 'wind', delay: 0 }]);
    expect(motion).toMatchObject({ duration: RUNE_TRAVEL_MS + RUNE_RETURN_MS, returns: [{
      ...pending.board[0][0], position, owner, destination: discarded ? 'discard' : 'hand', delay: RUNE_TRAVEL_MS,
    }] });
    const html = renderCombat(after, motion);
    expect(html.match(/<td aria-label="Empty square"[^]*?<\/td>/)?.[0])
      .toContain(`data-rune-return="out" style="animation-delay:${RUNE_TRAVEL_MS}ms"`);
    const hand = html.match(new RegExp(`<ul aria-label="${owner === 'player' ? 'Player' : 'Opponent'} hand"[^]*?<\\/ul>`))?.[0];
    expect(html).toContain('combat-card-flight');
    if (discarded) {
      expect(html).not.toContain('data-rune-arrival');
    } else {
      expect(hand).toMatch(new RegExp(`data-rune-arrival="" style="[^"]*animation-delay:${RUNE_TRAVEL_MS}ms;animation-duration:${RUNE_RETURN_MS}ms"`));
    }
    if (owner === 'opponent') expect(hand).not.toContain('data-discipline');
  });

  it('delays a Windstorm return until the rune that consumed it lands', () => {
    const catalog = STARTER_COMBAT_CATALOG;
    const opening = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['frost', 'wind', 'life'] },
      opponent: { roster: createStarterRoster('Goblin', 75), draftedDisciplines: ['fire', 'lightning', 'void'] },
    }, catalog, () => 0.99, { openingHandSize: 15, handLimit: 15 });
    const position = { row: 0, column: 0 };
    const armed = playStarterRune(opening, 'player', 'windstorm', position);
    const before = applyMatchCommand(armed, { type: 'end-turn', seat: 'player' }, catalog, () => 0);
    const burn = before.sides.opponent.hand.find((id) => before.cards[id].definitionId === 'burn');
    const after = playStarterRune(before, 'opponent', 'burn', position);
    const motion = getCombatBoardMotion(before, after, () => ({ left: 300, top: 80, width: 25, height: 35 }));
    const delay = RUNE_TRAVEL_MS + RUNE_FADE_MS;
    expect(motion).toMatchObject({ duration: delay + RUNE_RETURN_MS,
      returns: [{ cardId: burn, owner: 'opponent', position, power: STARTER_COMBAT_CATALOG.cards.windstorm.power, destination: 'hand', delay }],
    });
    const html = renderCombat(after, motion);
    expect(html).toContain('combat-card-flight');
    expect(html).toContain(`data-rune-return="out" style="animation-delay:${delay}ms"`);
    expect(html).toMatch(new RegExp(`data-rune-arrival="" style="[^"]*animation-delay:${delay}ms;animation-duration:${RUNE_RETURN_MS}ms"`));
  });

  it('shoots a Scorch fireball at every adjacent rune and buffs them on impact', () => {
    const catalog = STARTER_COMBAT_CATALOG;
    const opening = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['fire', 'life', 'wind'] },
      opponent: { roster: createStarterRoster('Goblin', 75), draftedDisciplines: ['lightning', 'frost', 'void'] },
    }, catalog, () => 0.99, { openingHandSize: 15, handLimit: 15, firstTurnFocus: 9 });
    const before = ['cinder', 'scorch', 'sprout'].reduce((match, definitionId, column) => {
      const cardId = match.sides.player.hand.find((id) => match.cards[id].definitionId === definitionId)!;
      return applyMatchCommand(match, { type: 'place-card', seat: 'player', cardId, position: { row: 0, column } }, catalog, () => 0);
    }, opening);
    const after = applyMatchCommand(before, { type: 'end-turn', seat: 'player' }, catalog, () => 0);
    const motion = getCombatBoardMotion(before, after);
    const scorch = { row: 0, column: 1 };
    const targets = [{ row: 0, column: 0 }, { row: 0, column: 2 }];
    expect(motion?.targetProjectiles).toMatchObject(targets.map((to) => ({ from: scorch, to, discipline: 'fire', delay: 0 })));
    expect(motion?.fireFlares.map(({ position, delay }) => ({ position, delay }))).toEqual(
      targets.map((position) => ({ position, delay: RUNE_TRAVEL_MS })),
    );
    const html = renderToStaticMarkup(<SharedCombatView match={after} dispatch={() => null} boardMotion={motion} />);
    for (const label of ['Firebolt, 5 Power, 0 Shield', 'Sprout, 2 Power, 5 Shield']) {
      expect(html.match(new RegExp(`<td aria-label="Player rune, ${label}"[^]*?<\\/td>`))?.[0]).toContain('combat-fire-flare');
    }
    expect(html.match(/<td aria-label="Player rune, Scorch[^]*?<\/td>/)?.[0]).not.toContain('combat-fire-flare');
    expect(motion?.turnPlayback?.frames.find(({ delay }) => delay === RUNE_TRAVEL_MS)?.board[0].map((cell) => cell?.power))
      .toEqual([6, 4, 3, undefined]);
  });

  it.each([
    { card: 'pyre', discipline: 'fire', squares: [0, 2], stat: 'power', beforeValue: 1, afterValue: 3 },
    { card: 'frost-nova', discipline: 'frost', squares: [0, 3], stat: 'shield', beforeValue: 0, afterValue: 2 },
  ] as const)('sends $discipline bolts from each contributor into $card before its stat changes', ({ card, discipline, squares, stat, beforeValue, afterValue }) => {
    const opening = createSharedMatch({
      player: { roster: createStarterRoster('Apprentice', 75), draftedDisciplines: ['fire', 'frost', 'life'] },
      opponent: { roster: createStarterRoster('Goblin', 75), draftedDisciplines: ['lightning', 'wind', 'void'] },
    }, STARTER_COMBAT_CATALOG, () => 0.99, { openingHandSize: 15, handLimit: 15, firstTurnFocus: 12 });
    const sprout = playStarterRune(opening, 'player', 'sprout', { row: 0, column: 0 });
    const firebolt = playStarterRune(sprout, 'player', 'cinder', { row: 0, column: 2 });
    const before = playStarterRune(firebolt, 'player', 'rimeguard', { row: 0, column: 3 });
    const to = { row: 0, column: 1 };
    const after = playStarterRune(before, 'player', card, to);
    const motion = getCombatBoardMotion(before, after, () => ({ left: 10, top: 20, width: 40, height: 40 }))!;

    expect(motion.targetProjectiles).toMatchObject(squares.map((column) => ({
      from: { row: 0, column }, to, discipline, delay: RUNE_TRAVEL_MS,
    })));
    expect(motion.castPlayback?.frames.map(({ board, delay }) => [delay, board[0][1]?.[stat]]))
      .toEqual([[0, beforeValue], [2 * RUNE_TRAVEL_MS, afterValue]]);
  });

  it('flares on Burn when its end-turn self-damage ends the match before the attack', () => {
    const catalog = STARTER_COMBAT_CATALOG;
    const opening = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 3), draftedDisciplines: ['fire', 'life', 'wind'] },
      opponent: { roster: createStarterRoster('Goblin', 75), draftedDisciplines: ['lightning', 'frost', 'void'] },
    }, catalog, () => 0.99, { openingHandSize: 15, handLimit: 15, firstTurnFocus: 9 });
    const position = { row: 0, column: 0 };
    const firebolt = opening.sides.player.hand.find((id) => opening.cards[id].definitionId === 'cinder')!;
    const burn = opening.sides.player.hand.find((id) => opening.cards[id].definitionId === 'burn')!;
    const target = applyMatchCommand(opening, { type: 'place-card', seat: 'player', cardId: firebolt, position }, catalog, () => 0);
    const before = applyMatchCommand(target, { type: 'place-card', seat: 'player', cardId: burn, position }, catalog, () => 0);
    const placement = getCombatBoardMotion(target, before, () => ({ left: 10, top: 20, width: 40, height: 40 }));
    expect(placement?.fireFlares).toMatchObject([{ cardId: burn, position, delay: RUNE_TRAVEL_MS }]);

    const after = applyMatchCommand(before, { type: 'end-turn', seat: 'player' }, catalog, () => 0);
    expect(after.sides.player.health).toBe(0);
    const motion = getCombatBoardMotion(before, after);
    expect(motion).toMatchObject({ attack: null, duration: END_TURN_FLASH_MS + END_TURN_EFFECT_PAUSE_MS,
      fireFlares: [{ cardId: burn, position, delay: 0, duration: END_TURN_FLASH_MS }] });
    const html = renderToStaticMarkup(<SharedCombatView match={after} dispatch={() => null} boardMotion={motion} />);
    expect(html.match(/<td aria-label="Player rune, Burn, [^"]+"[^]*?<\/td>/)?.[0]).toContain('combat-fire-flare');
  });

  it.each(['player', 'opponent'] as const)('plays %s end-turn effects in board order before attacking', (seat) => {
    const catalog = STARTER_COMBAT_CATALOG;
    const defender = seat === 'player' ? 'opponent' : 'player';
    const activeEntry = { roster: createStarterRoster('Active', 75), draftedDisciplines: ['fire', 'frost', 'lightning'] };
    const defendingEntry = { roster: createStarterRoster('Defending', 75), draftedDisciplines: ['life', 'wind', 'void'] };
    const opening = createSharedMatch({ [seat]: activeEntry, [defender]: defendingEntry } as Record<MatchSeat, typeof activeEntry>,
      catalog, () => 0.99, { firstSeat: seat, firstTurnFocus: 12, openingHandSize: 15, handLimit: 15 });
    const armor = playStarterRune(opening, seat, 'ice-block', { row: 1, column: 0 });
    const charge = playStarterRune(armor, seat, 'charge', { row: 0, column: 2 });
    const firebolt = playStarterRune(charge, seat, 'cinder', { row: 1, column: 1 });
    const before = playStarterRune(firebolt, seat, 'scorch', { row: 0, column: 0 });
    const after = applyMatchCommand(before, { type: 'end-turn', seat }, catalog, () => 0);
    const motion = getCombatBoardMotion(before, after)!;
    const boltStep = RUNE_TRAVEL_MS + END_TURN_EFFECT_PAUSE_MS;
    const chargeStep = END_TURN_FLASH_MS + END_TURN_EFFECT_PAUSE_MS;
    const armorStart = boltStep + chargeStep;
    const attackStart = armorStart + boltStep;
    const frames = motion.turnPlayback!.frames;

    expect(motion.runePulses.map(({ cardId, delay }) => [cardId, delay])).toEqual([
      [before.board[0][0]?.cardId, 0], [before.board[0][2]?.cardId, boltStep], [before.board[1][0]?.cardId, armorStart],
    ]);
    expect(frames.map(({ board, sides, delay, attacking }) => ({ delay, attacking,
      firebolt: board[1][1]?.power, charge: board[0][2]?.power, shield: board[1][1]?.shield, health: sides[defender].health,
    }))).toEqual([
      { delay: 0, attacking: false, firebolt: 5, charge: 2, shield: 0, health: 75 },
      { delay: RUNE_TRAVEL_MS, attacking: false, firebolt: 6, charge: 2, shield: 0, health: 75 },
      { delay: boltStep, attacking: false, firebolt: 6, charge: 3, shield: 0, health: 75 },
      { delay: armorStart + RUNE_TRAVEL_MS, attacking: false, firebolt: 6, charge: 3, shield: 1, health: 75 },
      { delay: attackStart, attacking: true, firebolt: 6, charge: 3, shield: 1, health: after.sides[defender].health },
    ]);
    expect(motion.attack?.power.delay).toBe(attackStart);
    expect(motion.turnPlayback?.handoffDelay).toBe(attackStart + motion.attack!.power.duration);
    const activeLabel = seat === 'player' ? 'Player' : 'Opponent';
    const defendingLabel = seat === 'player' ? 'Opponent' : 'Player';
    expect(renderCombat(before)).toContain(`aria-label="${activeLabel}" aria-current="true"`);
    expect(renderCombat(after, motion)).not.toContain('aria-current="true"');
    expect(renderCombat(after)).toContain(`aria-label="${defendingLabel}" aria-current="true"`);
  });

  it('finishes an end-turn projectile and its Overload return before the next rune triggers', () => {
    const catalog = STARTER_COMBAT_CATALOG;
    const opening = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['fire', 'frost', 'void'] },
      opponent: { roster: createStarterRoster('Goblin', 75), draftedDisciplines: ['wind', 'lightning', 'life'] },
    }, catalog, () => 0.99, { firstSeat: 'opponent', openingHandSize: 15, handLimit: 15 });
    const enemyRune = playStarterRune(opening, 'opponent', 'windstorm', { row: 0, column: 3 });
    const playerTurn = applyMatchCommand(enemyRune, { type: 'end-turn', seat: 'opponent' }, catalog, () => 0);
    const darkness = playStarterRune(playerTurn, 'player', 'darkness', { row: 0, column: 0 });
    const before = playStarterRune(darkness, 'player', 'ice-block', { row: 1, column: 0 });
    const after = applyMatchCommand(before, { type: 'end-turn', seat: 'player' }, catalog, () => 0);
    const motion = getCombatBoardMotion(before, after)!;
    const nextEffect = 2 * RUNE_TRAVEL_MS + RUNE_RETURN_MS + END_TURN_EFFECT_PAUSE_MS;

    expect(motion.targetProjectiles).toMatchObject([
      { discipline: 'void', delay: 0 }, { discipline: 'wind', delay: RUNE_TRAVEL_MS },
    ]);
    expect(motion.returns).toMatchObject([{ delay: 2 * RUNE_TRAVEL_MS, cardId: before.board[0][0]?.cardId }]);
    expect(motion.runePulses).toContainEqual(expect.objectContaining({ cardId: before.board[1][0]?.cardId, delay: nextEffect }));
    expect(motion.attack?.power.delay).toBe(nextEffect + END_TURN_FLASH_MS + END_TURN_EFFECT_PAUSE_MS);
  });

  it('puffs at the hand and landing square for a Void play, then at its selected Destroy target', () => {
    const catalog = STARTER_COMBAT_CATALOG;
    const opening = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['fire', 'life', 'void'] },
      opponent: { roster: createStarterRoster('Goblin', 75), draftedDisciplines: ['lightning', 'frost', 'wind'] },
    }, catalog, () => 0.99, { openingHandSize: 15, handLimit: 15, firstTurnFocus: 9 });
    const cinder = opening.sides.player.hand.find((id) => opening.cards[id].definitionId === 'cinder')!;
    const victim = { row: 0, column: 0 };
    const before = applyMatchCommand(opening, { type: 'place-card', seat: 'player', cardId: cinder, position: victim }, catalog, () => 0);
    const tendrils = before.sides.player.hand.find((id) => before.cards[id].definitionId === 'void-shatter')!;
    const pending = applyMatchCommand(before, {
      type: 'place-card', seat: 'player', cardId: tendrils, position: { row: 0, column: 1 },
    }, catalog, () => 0);
    const getHandBounds = vi.fn(() => ({ left: 30, top: 50, width: 70, height: 100 }));
    const placement = getCombatBoardMotion(before, pending, getHandBounds);
    const landed = renderToStaticMarkup(<SharedCombatView match={pending} dispatch={() => null} boardMotion={placement} />);
    expect(landed).not.toContain('data-targeting');
    expect(getHandBounds).toHaveBeenCalledWith('player', before.sides.player.hand.indexOf(tendrils), 'card');
    expect(landed).toMatch(/aria-label="Player rune, Void Tendrils, 1 Power, 0 Shield"[^]*?class="combat-rune-mist" data-discipline="void"[^]*?<\/td>/);
    expect(landed).toContain('data-hand="true" style="left:30px;top:50px;width:70px;height:100px;');
    expect(landed).toContain('data-projectile="void"');

    const after = applyMatchCommand(pending, { type: 'select-target', seat: 'player', position: victim }, catalog, () => 0);
    const destruction = getCombatBoardMotion(pending, after, getHandBounds);
    expect(destruction?.removed).toMatchObject([{ cardId: cinder, sourceId: tendrils, position: victim, smoke: true }]);
    expect(destruction?.targetProjectiles).toMatchObject([{ discipline: 'void', from: { row: 0, column: 1 }, to: victim }]);
    expect(destruction?.removed[0].delay).toBe(RUNE_TRAVEL_MS);
    expect(destruction?.duration).toBeGreaterThanOrEqual(RUNE_TRAVEL_MS + RUNE_MIST_MS);
    expect(destruction?.pileTransfers).toEqual([]);
    const resolved = renderToStaticMarkup(<SharedCombatView match={after} dispatch={() => null} boardMotion={destruction} />);
    expect(resolved.match(/<td aria-label="Empty square"[^]*?<\/td>/)?.[0]).toContain('class="combat-rune-mist" data-discipline="void"');
    expect(resolved.match(/class="combat-rune-mist"/g)).toHaveLength(1);
    expect(renderCombat(after)).not.toContain('combat-rune-mist');
  });

  it.each(['player', 'opponent'] as const)('moves a %s discard from its hand to its discard pile', (seat) => {
    const catalog = STARTER_COMBAT_CATALOG;
    const voidDisciplines = ['void', 'fire', 'life'];
    const otherDisciplines = ['lightning', 'frost', 'wind'];
    const before = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: seat === 'player' ? voidDisciplines : otherDisciplines },
      opponent: { roster: createStarterRoster('Goblin', 75), draftedDisciplines: seat === 'opponent' ? voidDisciplines : otherDisciplines },
    }, catalog, () => 0.99, { firstSeat: seat, openingHandSize: 15, handLimit: 15 });
    const { hand } = before.sides[seat];
    const darkMatter = hand.find((id) => before.cards[id].definitionId === 'void-blast')!;
    const shadowbolt = hand.find((id) => before.cards[id].definitionId === 'void-shard')!;
    const remainingHand = hand.filter((id) => id !== darkMatter);
    const random = () => (remainingHand.indexOf(shadowbolt) + 0.5) / remainingHand.length;
    const after = applyMatchCommand(before, {
      type: 'place-card', seat, cardId: darkMatter, position: { row: 0, column: 0 },
    }, catalog, random);
    expect(after.sides[seat].discardPile).toContain(shadowbolt);
    const bounds = { left: 30, top: 50, width: 70, height: 100 };
    const getHandBounds = vi.fn(() => bounds);
    const motion = getCombatBoardMotion(before, after, getHandBounds);
    expect(motion?.handMist.map(({ cardId }) => cardId)).toEqual([darkMatter]);
    expect(motion?.pileTransfers).toMatchObject([{
      seat, cardId: shadowbolt, from: { zone: 'hand', bounds }, to: 'discard', delay: RUNE_TRAVEL_MS,
    }]);
    expect(getHandBounds).toHaveBeenCalledWith(seat, hand.indexOf(darkMatter), 'card');
    expect(getHandBounds).toHaveBeenCalledWith(seat, hand.indexOf(shadowbolt), 'card');
    const flight = renderCombat(after, motion).match(/combat-card-flight[\s\S]*/)?.[0];
    if (seat === 'player') expect(flight).toContain('Shadowbolt');
    else expect(flight).not.toContain('data-discipline');
  });

  it.each(['player', 'opponent'] as const)('deals both hands and moves %s paid draws to the hand or discard', (seat) => {
    const catalog = STARTER_COMBAT_CATALOG;
    const opening = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['fire', 'frost', 'wind'] },
      opponent: { roster: createStarterRoster('Goblin', 75), draftedDisciplines: ['lightning', 'void', 'life'] },
    }, catalog, () => 0.99, { firstSeat: seat, openingHandSize: 1, handLimit: 2 });
    const deal = getCombatBoardMotion(null, opening);
    expect(deal?.pileTransfers).toMatchObject(['player', 'opponent'].map((owner) => ({
      seat: owner, from: { zone: 'draw' }, to: 'hand', delay: 0,
    })));
    expect(getCombatBoardMotion(opening, opening)).toBeNull();

    const draw = { type: 'draw-card', seat } as const;
    const after = applyMatchCommand(opening, draw, catalog, () => 0);
    expect(getCombatBoardMotion(opening, after)).toMatchObject({ duration: PILE_TRANSFER_MS, pileTransfers: [{
      seat, cardId: opening.sides[seat].drawPile[0], from: { zone: 'draw' }, to: 'hand', delay: 0,
    }] });

    const overflow = applyMatchCommand(after, draw, catalog, () => 0);
    expect(getCombatBoardMotion(after, overflow)).toMatchObject({ duration: PILE_TRANSFER_MS, pileTransfers: [{
      seat, from: { zone: 'draw' }, to: 'discard', delay: 0,
    }] });
    const html = renderCombat(overflow);
    expect(html).toContain(`aria-label="Draw pile, ${overflow.sides.player.drawPile.length} runes" aria-haspopup="dialog"`);
    expect(html.match(/aria-label="Opponent piles"[\s\S]+?<\/footer>/)?.[0]).not.toContain('<button');
  });

  it.each(['player', 'opponent'] as const)('casts %s Life runes in green mist and flashes the rune whose passive triggers', (seat) => {
    const catalog = STARTER_COMBAT_CATALOG;
    const lifeDisciplines = ['life', 'fire', 'void'];
    const otherDisciplines = ['lightning', 'frost', 'wind'];
    const opening = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: seat === 'player' ? lifeDisciplines : otherDisciplines },
      opponent: { roster: createStarterRoster('Goblin', 75), draftedDisciplines: seat === 'opponent' ? lifeDisciplines : otherDisciplines },
    }, catalog, () => 0.99, { firstSeat: seat, openingHandSize: 15, handLimit: 15, firstTurnFocus: 9 });
    const armed = playStarterRune(opening, seat, 'regrowth', { row: 0, column: 0 });
    const before = { ...armed, sides: { player: { ...armed.sides.player, health: 60 }, opponent: { ...armed.sides.opponent, health: 60 } } };
    const landed = playStarterRune(before, seat, 'healing-rain', { row: 0, column: 1 });
    const bounds = { left: 30, top: 50, width: 70, height: 100 };
    const getHandBounds = vi.fn(() => bounds);
    const rain = landed.board[0][1]!.cardId;
    const regrowth = landed.board[0][0]!.cardId;
    const playMotion = getCombatBoardMotion(before, landed, getHandBounds);
    expect(getHandBounds).toHaveBeenCalledWith(seat, before.sides[seat].hand.indexOf(rain), 'card');
    expect(playMotion).toMatchObject({
      placementMist: 'life', handMist: [{ cardId: rain, bounds, discipline: 'life' }],
      runePulses: [{ cardId: regrowth, tone: 'life', delay: playMotion?.landingDelay }],
    });
    const html = renderCombat(landed, playMotion);
    expect(html).toContain('class="combat-rune-mist" data-discipline="life" data-hand="true"');
    expect(html.match(/<td aria-label="(?:Player|Opponent) rune, Healing Rain[^]*?<\/td>/)?.[0])
      .toContain('class="combat-rune-mist" data-discipline="life"');
    expect(html.match(/<td aria-label="(?:Player|Opponent) rune, Regrowth[^]*?<\/td>/)?.[0])
      .toContain('class="combat-rune-artwork__pulse" data-tone="life"');
    expect(playMotion?.lifeArcs).toMatchObject([
      { from: { bounds }, to: { row: 0, column: 1 }, delay: 0 },
      { from: { position: { row: 0, column: 0 } }, to: { seat }, delay: LIFE_REACH_MS },
    ]);
    expect(playMotion?.landingDelay).toBe(LIFE_REACH_MS);
    expect(playMotion?.castPlayback?.frames.map(({ sides, delay }) => [delay, sides[seat].health]))
      .toEqual([[0, 60], [2 * LIFE_REACH_MS, 62]]);
    expect(html).toContain('class="combat-life-arc"');

    const after = applyMatchCommand(landed, { type: 'end-turn', seat }, catalog, () => 0);
    const turnMotion = getCombatBoardMotion(landed, after);
    expect(turnMotion?.runePulses).toMatchObject([{ cardId: rain, tone: 'life', delay: 0 }]);
    expect(turnMotion?.lifeArcs).toMatchObject([seat, seat === 'player' ? 'opponent' : 'player'].map((recipient) => ({
      from: { position: { row: 0, column: 1 } }, to: { seat: recipient }, delay: 0,
    })));
    expect(renderCombat(after, turnMotion).match(/<td aria-label="(?:Player|Opponent) rune, Healing Rain[^]*?<\/td>/)?.[0])
      .toContain('class="combat-rune-artwork__pulse" data-tone="life"');
    expect(renderCombat(after)).not.toContain('combat-rune-artwork__pulse');
  });

  it('shows blocked damage before Health during attack playback', () => {
    const catalog = { ...STARTER_COMBAT_CATALOG, cards: { ...STARTER_COMBAT_CATALOG.cards,
      cinder: { ...STARTER_COMBAT_CATALOG.cards.cinder, power: 8 },
      rimeguard: { ...STARTER_COMBAT_CATALOG.cards.rimeguard, shield: 6 },
    } };
    const opening = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['fire', 'life', 'wind'] },
      opponent: { roster: createStarterRoster('Goblin', 18), draftedDisciplines: ['lightning', 'frost', 'void'] },
    }, catalog, () => 0.99, { firstSeat: 'opponent', openingHandSize: 15, handLimit: 15 });
    const rimeguard = opening.sides.opponent.hand.find((id) => opening.cards[id].definitionId === 'rimeguard')!;
    const defended = applyMatchCommand(opening, {
      type: 'place-card', seat: 'opponent', cardId: rimeguard, position: { row: 0, column: 0 },
    }, catalog, () => 0);
    const playerTurn = applyMatchCommand(defended, { type: 'end-turn', seat: 'opponent' }, catalog, () => 0);
    expect(getCombatBoardMotion(defended, playerTurn)?.attack).toMatchObject({
      attacker: 'opponent',
      defender: 'player',
      health: { from: 75, to: 73 },
    });

    const attacker = playerTurn.sides.player.hand.find((id) => playerTurn.cards[id].definitionId === 'cinder')!;
    const ready = applyMatchCommand(playerTurn, {
      type: 'place-card', seat: 'player', cardId: attacker, position: { row: 1, column: 0 },
    }, catalog, () => 0);
    const attacked = applyMatchCommand(ready, { type: 'end-turn', seat: 'player' }, catalog, () => 0);
    const motion = getCombatBoardMotion(ready, attacked);
    expect(motion?.attack).toMatchObject({
      attacker: 'player',
      defender: 'opponent',
      power: { from: 8, to: 0, delay: 0 },
      health: { from: 18, to: 16, delay: (motion?.attack?.power.duration ?? 0) * 6 / 8 },
    });
    expect(attacked.board[0][0]?.shield).toBe(6);
    expect(motion?.duration).toBe(motion?.attack?.power.duration);
    expect(renderCombat(attacked)).toMatch(/>Power<\/dt><dd><span class="sr-only">8<\/span>/);
  });

  it('places Power and Shield side by side in the title box', () => {
    const card = { ...STARTER_COMBAT_CATALOG.cards.rimeguard, consume: { owner: 'friendly' },
      passive: { trigger: 'end-turn', effect: { type: 'grant-shield', amount: 1 } } } as const;
    const html = renderToStaticMarkup(<SharedRuneCard card={card} size="compact" />);
    expect(html).toMatch(/shared-rune-card__box shared-rune-card__header"><span[^>]*combat-stat-badge--power[^>]*>2<span class="sr-only"> power<\/span><\/span><span[^>]*combat-stat-badge--shield[^>]*>3<span class="sr-only"> shield<\/span><\/span><span[^>]*>Ice Block<\/span><\/span><span class="shared-rune-card__artwork"/);
    expect(html).toMatch(/shared-rune-card__artwork"><span class="combat-rune-artwork" data-owner="player".*ice-block\.jpg.*combat-rune-artwork__symbol/);
    expect(html).toContain('<span class="shared-rune-card__box shared-rune-card__effects"><span><strong>Consume</strong> a friendly rune</span></span>');
    expect(html).toMatch(/shared-rune-card__effects--passive"><span><strong>End:<\/strong> <span class="shared-rune-card__stat-effect">Gain\s+<span[^>]*combat-stat-badge--shield[^>]*>1<span class="sr-only"> shield/);
    const plain = renderToStaticMarkup(<SharedRuneCard card={STARTER_COMBAT_CATALOG.cards.cinder} size="compact" />);
    expect(plain).toContain('<span class="shared-rune-card__box shared-rune-card__effects"></span>');
    expect(plain).toMatch(/combat-stat-badge--shield[^>]*>0<span class="sr-only"> shield/);
  });

  it('renders variable Power and Shield and healing as resource badges', () => {
    const nova = renderToStaticMarkup(<SharedRuneCard card={STARTER_COMBAT_CATALOG.cards['frost-nova']} size="compact" />);
    expect(nova).toMatch(/Gain <span[^>]*combat-stat-badge--power[^>]*>1<span class="sr-only"> power<\/span><\/span> for every rune with <span[^>]*combat-stat-badge--shield/);
    const regrowth = renderToStaticMarkup(<SharedRuneCard card={STARTER_COMBAT_CATALOG.cards.regrowth} size="compact" />);
    expect(regrowth).toMatch(/Gain <span[^>]*combat-stat-badge--health[^>]*>2<span class="sr-only"> health/);
    const burn = renderToStaticMarkup(<SharedRuneCard card={STARTER_COMBAT_CATALOG.cards.burn} size="compact" />);
    expect(burn).toContain('<strong>Consume</strong> a rune');
    expect(burn).toMatch(/this rune&#x27;s <span[^>]*combat-stat-badge--power/);
  });

  it('uses Focus badges for gains and losses and shortens passive timings', () => {
    const gust = STARTER_COMBAT_CATALOG.cards.gust;
    const card = {
      ...gust,
      cast: { type: 'change-focus', target: 'self', amount: 1 },
      passive: { trigger: 'end-turn', effect: { type: 'change-focus', target: 'opponent', amount: -2 } },
    } as const;
    const html = renderToStaticMarkup(<SharedRuneCard card={card} size="compact" />);
    expect(html).toMatch(/shared-rune-card__stat-effect">Gain\s+<span class="[^"]*combat-stat-badge--focus[^"]*">1<span class="sr-only"> focus/);
    expect(html).toMatch(/<strong>End:<\/strong> <span class="shared-rune-card__stat-effect">Opponent loses\s+<span class="[^"]*combat-stat-badge--focus[^"]*">2<span class="sr-only"> focus/);
  });

  it('highlights eligible Destroy targets and disables End Turn until the choice resolves', () => {
    const catalog = effectCatalog;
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
    play('void-shard', 0, 0);
    play('spark', 0, 1);
    const pending = match;
    const targets = getPendingTargetPositions(pending, catalog);

    const html = renderCombat(pending);
    expect(html).toContain('data-targeting="true"');
    expect(html).toMatch(/class="combat-messages"><div[^>]*role="status"[^>]*>Select 1 rune to destroy\.<\/div>/);
    expect(targets).toEqual([{ row: 0, column: 0 }, { row: 0, column: 2 }]);
    expect(html.match(/data-spotlight="true"/g)).toHaveLength(targets.length);
    expect(html.match(/aria-label="Destroy at row \d+, column \d+"/g)).toHaveLength(targets.length);
    expect(html.match(/<table.*?<\/table>/)?.[0]).not.toContain('tabindex="0"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>End Turn<\/button>/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>DRAW /);

    const choice = applyMatchCommand(pending, { type: 'select-target', seat: 'player', position: targets[0] }, catalog, () => 0);
    const resolved = renderCombat(choice);
    expect(resolved).not.toContain('data-targeting');
    expect(resolved).not.toContain('Select 1 rune to destroy.');
    expect(resolved).toContain('Shadowbolt (R1 C1) was destroyed by Lightning Bolt.');
    expect(resolved).toContain('triggered Overload.');
    expect(choice.board[0][1]?.power).toBe(5);
    expect(choice.board[0][2]).not.toBeNull();
    expect(resolved).toContain('title="End turn"');
  });

  it('allows paid Draw with a full hand and leaves End Turn available at zero Focus', () => {
    const store = createCombatPreviewStore();
    const { dispatch } = store.getState();
    dispatch({ type: 'draw-card', seat: 'player' });
    const fullHand = renderCombat(store.getState().match);
    expect(fullHand).toMatch(/<button(?![^>]*disabled="")[^>]*>DRAW /);
    expect(fullHand).not.toContain('Draw goes to discard');
    expect(fullHand).toContain('Arcane Apprentice drew 1 rune.');

    for (let draws = 0; draws < 2; draws += 1) dispatch({ type: 'draw-card', seat: 'player' });
    const spent = renderCombat(store.getState().match);
    expect(spent).toMatch(/>Focus<\/dt><dd><span class="sr-only" aria-live="polite">0<\/span>/);
    expect(spent).toMatch(/<button[^>]*disabled=""[^>]*>DRAW /);
    expect(spent).toContain('title="End turn"');
  });
});
