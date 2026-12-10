import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SharedAdventureView } from '../features/gameplay/components/SharedAdventureView';
import { SharedCombatView } from '../features/gameplay/components/SharedCombatView';
import { SharedRuneCard } from '../features/gameplay/components/SharedRuneCard';
import { getCombatBoardMotion, RUNE_FADE_MS, RUNE_TRAVEL_MS, VOID_SMOKE_MS } from '../features/gameplay/components/combatBoardMotion';
import { createCombatPreviewStore } from '../state/stores/combatPreviewStore';
import { advanceAdventure, createAdventureSession } from '../utils/adventureSession';
import { saveSoloState } from '../utils/soloPersistence';
import { applyMatchCommand, createSharedMatch } from '../utils/sharedCombat';
import { createStarterRoster, STARTER_COMBAT_CATALOG } from '../utils/sharedCombatCatalog';
import { getPendingTargetPositions } from '../utils/sharedCombatEffects';
import type { SharedMatch } from '../types/sharedCombat';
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
    expect(draft.match(/data-static="true"/g)).toHaveLength(8);
    expect(draft).toContain('class="discipline-rune-art board-fire"');
    for (const disciplineId of ['frost', 'wind', 'void', 'life', 'lightning']) {
      expect(draft).toContain(`class="discipline-rune-art board-element board-element--${disciplineId}"`);
    }
    expect(draft).not.toMatch(/Shared board|Start Match|Firebolt|1 \/ 3 picked/);
    for (const disciplineId of ['wind', 'lightning']) {
      draftSession = advanceAdventure(draftSession, { type: 'pick', disciplineId });
    }
    const complete = render(draftSession);
    expect(complete).toContain('Start Match');
    expect(complete).not.toContain('Empty draft slot');
    expect(render(advanceAdventure(draftSession, { type: 'start-match' }))).toContain('Shared board');
  });

  it('renders board Power and side Shield while keeping undrawn identities private', () => {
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
    expect(opening.match(/Firebolt<\/span>.*?<\/button>/)?.[0]).not.toContain('combat-stat-badge--shield');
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
    expect(opponentPanel).toMatch(/>Focus<\/dt><dd><span class="sr-only" aria-live="polite">5<\/span>/);
    expect(playerPanel).not.toContain('Fire · Wind · Life');
    expect(opponentPanel).not.toContain('Frost · Void · Lightning');

    dispatch({ type: 'place-card', seat: 'player', cardId: match.sides.player.hand[0], position: { row: 0, column: 0 } });
    dispatch({ type: 'end-turn', seat: 'player' });
    const afterOpponent = store.getState().match;
    const defended = { ...afterOpponent, sides: { ...afterOpponent.sides,
      opponent: { ...afterOpponent.sides.opponent, shield: 8 },
    } };
    const html = renderCombat(defended);
    const playerCell = html.match(/<td aria-label="Player rune, Firebolt, 4 Power".*?<\/td>/)?.[0];
    const opponentCell = html.match(/<td aria-label="Opponent rune, Ice Block, 3 Power".*?<\/td>/)?.[0];
    expect(playerCell).toContain('data-owner="player"');
    expect(playerCell).toContain('tabindex="0"');
    expect(playerCell).toMatch(/combat-rune-artwork" data-owner="player" role="img" aria-label="Firebolt".*firebolt\.jpg.*combat-rune-artwork__symbol/);
    expect(playerCell).toMatch(/combat-stat-badge--power[^>]*>4<span/);
    expect(playerCell).not.toContain('combat-stat-badge--shield');
    expect(opponentCell).toContain('data-owner="opponent"');
    expect(opponentCell).toMatch(/combat-rune-artwork" data-owner="opponent" role="img" aria-label="Ice Block".*ice-block\.jpg.*combat-rune-artwork__symbol/);
    expect(opponentCell).toMatch(/combat-stat-badge--power[^>]*>3<span/);
    expect(opponentCell).not.toContain('combat-stat-badge--shield');
    expect(html.match(/shared-rune-card--back/g)).toHaveLength(4);
    expect(html.match(/<section aria-label="Player".*?<\/section>/)?.[0]).toMatch(/>Power<\/dt><dd><span class="sr-only">4<\/span>/);
    expect(html.match(/<section aria-label="Opponent".*?<\/section>/)?.[0]).toMatch(/>Shield<\/dt><dd><span class="sr-only">8<\/span>/);

    const attacked = renderCombat(applyMatchCommand(
      defended, { type: 'end-turn', seat: 'player' }, STARTER_COMBAT_CATALOG, () => 0,
    ));
    expect(attacked).toContain('Attacked Goblin with 4 Power.');
    expect(attacked).toContain('Goblin absorbed 4 damage');
    expect(attacked.match(/<section aria-label="Opponent".*?<\/section>/)?.[0]).toMatch(/>Shield<\/dt><dd><span class="sr-only">4<\/span>/);
  });

  it('renders the placed rune and removal layers with the appropriate fade timing', () => {
    const catalog = effectCatalog;
    const match = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['fire', 'life', 'wind'] },
      opponent: { roster: createStarterRoster('Goblin', 18), draftedDisciplines: ['lightning', 'frost', 'void'] },
    }, catalog, () => 0.99, { openingHandSize: 15, handLimit: 15, firstTurnFocus: 5 });
    const position = { row: 0, column: 0 };
    const cinder = match.sides.player.hand.find((id) => match.cards[id].definitionId === 'cinder')!;
    const placed = applyMatchCommand(match, { type: 'place-card', seat: 'player', cardId: cinder, position }, catalog, () => 0);
    const getOrigin = vi.fn(() => ({ left: 10, top: 20, width: 40, height: 40 }));
    const renderChange = (before: SharedMatch, after: SharedMatch) => renderToStaticMarkup(
      <SharedCombatView match={after} dispatch={() => null}
        boardMotion={getCombatBoardMotion(before, after, getOrigin)} />,
    );
    const placement = renderChange(match, placed);
    expect(placement).toMatch(/combat-board__flying-artwork"[^>]*><span class="combat-rune-artwork" data-owner="player"/);
    expect(placement).toContain(`rune-fade-in ${RUNE_FADE_MS}ms ease ${RUNE_TRAVEL_MS}ms both`);
    expect(getOrigin).toHaveBeenLastCalledWith('player', match.sides.player.hand.indexOf(cinder));

    const gust = placed.sides.player.hand.find((id) => match.cards[id].definitionId === 'gust')!;
    const consumed = applyMatchCommand(placed, { type: 'place-card', seat: 'player', cardId: gust, position }, catalog, () => 0);
    const consumeHtml = renderChange(placed, consumed);
    expect(consumeHtml).toContain(`rune-fade-in ${RUNE_FADE_MS}ms ease ${RUNE_TRAVEL_MS}ms both`);
    expect(consumeHtml).toContain(`rune-fade-out ${RUNE_FADE_MS}ms ease ${RUNE_TRAVEL_MS}ms both`);

    const sprout = match.sides.player.hand.find((id) => match.cards[id].definitionId === 'sprout')!;
    const withTarget = applyMatchCommand(match, { type: 'place-card', seat: 'player', cardId: sprout, position }, catalog, () => 0);
    const opponentTurn = applyMatchCommand(withTarget, { type: 'end-turn', seat: 'player' }, catalog, () => 0);
    const spark = opponentTurn.sides.opponent.hand.find((id) => match.cards[id].definitionId === 'spark')!;
    const pending = applyMatchCommand(opponentTurn, {
      type: 'place-card', seat: 'opponent', cardId: spark, position: { row: 0, column: 1 },
    }, catalog, () => 0);
    expect(renderChange(opponentTurn, pending)).toMatch(/combat-board__flying-artwork"[^>]*><span class="combat-rune-artwork" data-owner="opponent"/);
    expect(getOrigin).toHaveBeenLastCalledWith('opponent', opponentTurn.sides.opponent.hand.indexOf(spark));
    const destroyed = applyMatchCommand(pending, { type: 'select-target', seat: 'opponent', position }, catalog, () => 0);
    const nonVoidDestruction = renderChange(pending, destroyed);
    expect(nonVoidDestruction).toContain(`rune-fade-out ${RUNE_FADE_MS}ms ease 0ms both`);
    expect(nonVoidDestruction).not.toContain('combat-void-smoke');
  });

  it('puffs at the hand and landing square for a Void play, then at its selected Destroy target', () => {
    const catalog = STARTER_COMBAT_CATALOG;
    const opening = createSharedMatch({
      player: { roster: createStarterRoster('Arcane Apprentice', 75), draftedDisciplines: ['fire', 'life', 'void'] },
      opponent: { roster: createStarterRoster('Goblin', 75), draftedDisciplines: ['lightning', 'frost', 'wind'] },
    }, catalog, () => 0.99, { openingHandSize: 15, handLimit: 15, firstTurnFocus: 5 });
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
    expect(getHandBounds).toHaveBeenCalledWith('player', before.sides.player.hand.indexOf(tendrils), 'card');
    expect(landed).toMatch(/aria-label="Player rune, Void Tendrils, 1 Power"[^]*?combat-void-smoke[^]*?<\/td>/);
    expect(landed).toContain('data-hand="true" style="left:30px;top:50px;width:70px;height:100px;');
    expect(landed).not.toContain('combat-board__flying-artwork');

    const after = applyMatchCommand(pending, { type: 'select-target', seat: 'player', position: victim }, catalog, () => 0);
    const destruction = getCombatBoardMotion(pending, after, getHandBounds);
    expect(destruction?.removed).toMatchObject([{ cardId: cinder, sourceId: tendrils, position: victim, smoke: true }]);
    expect(destruction?.duration).toBeGreaterThanOrEqual(VOID_SMOKE_MS);
    const resolved = renderToStaticMarkup(<SharedCombatView match={after} dispatch={() => null} boardMotion={destruction} />);
    expect(resolved.match(/<td aria-label="Empty square"[^]*?<\/td>/)?.[0]).toContain('combat-void-smoke');
    expect(resolved.match(/class="combat-void-smoke"/g)).toHaveLength(1);
    expect(renderCombat(after)).not.toContain('combat-void-smoke');
  });

  it.each(['player', 'opponent'] as const)('uses hand smoke for %s Void plays while keeping hidden discards private', (seat) => {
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
    const getHandBounds = vi.fn(() => ({ left: 30, top: 50, width: 70, height: 100 }));
    const motion = getCombatBoardMotion(before, after, getHandBounds);
    expect(motion?.handSmoke.map(({ cardId }) => cardId)).toEqual(seat === 'player' ? [darkMatter, shadowbolt] : [darkMatter]);
    expect(getHandBounds).toHaveBeenCalledWith(seat, hand.indexOf(darkMatter), 'card');
  });

  it('spends the committed Power against Shield before Health during attack playback', () => {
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
      health: { from: 75, to: 72 },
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
      shield: { from: 6, to: 0, delay: 0 },
      health: { from: 18, to: 16, delay: motion?.attack?.shield.duration },
    });
    expect(motion?.attack?.shield.duration).toBeGreaterThan(0);
    expect(motion?.duration).toBeGreaterThan(motion?.attack?.power.duration ?? 0);
    expect(renderCombat(attacked)).toMatch(/>Power<\/dt><dd><span class="sr-only">8<\/span>/);
  });

  it('places Power in the title box and Shield gains in the effect boxes below the art', () => {
    const card = { ...STARTER_COMBAT_CATALOG.cards.rimeguard, consume: { owner: 'friendly' },
      passive: { trigger: 'end-turn', effect: { type: 'grant-shield', amount: 1 } } } as const;
    const html = renderToStaticMarkup(<SharedRuneCard card={card} size="compact" />);
    expect(html).toMatch(/shared-rune-card__box shared-rune-card__header"><span[^>]*combat-stat-badge--power[^>]*>3<span class="sr-only"> power<\/span><\/span><span[^>]*>Ice Block<\/span><\/span><span class="shared-rune-card__artwork"/);
    expect(html).toMatch(/shared-rune-card__artwork"><span class="combat-rune-artwork" data-owner="player".*ice-block\.jpg.*combat-rune-artwork__symbol/);
    expect(html).toMatch(/shared-rune-card__box shared-rune-card__effects"><span><strong>Consume<\/strong> a friendly rune<\/span><span><span class="shared-rune-card__stat-effect">Gain\s+<span[^>]*combat-stat-badge--shield[^>]*>6<span class="sr-only"> shield/);
    expect(html).toMatch(/shared-rune-card__effects--passive"><span><strong>End:<\/strong> <span class="shared-rune-card__stat-effect">Gain\s+<span[^>]*combat-stat-badge--shield[^>]*>1<span class="sr-only"> shield/);
    const plain = renderToStaticMarkup(<SharedRuneCard card={STARTER_COMBAT_CATALOG.cards.cinder} size="compact" />);
    expect(plain).toContain('<span class="shared-rune-card__box shared-rune-card__effects"></span>');
    expect(plain).not.toContain('combat-stat-badge--shield');
  });

  it('renders variable Power and Shield and healing as resource badges', () => {
    const nova = renderToStaticMarkup(<SharedRuneCard card={STARTER_COMBAT_CATALOG.cards['frost-nova']} size="compact" />);
    expect(nova).toMatch(/Lose all <span[^>]*combat-stat-badge--shield[^>]*><span class="sr-only"> shield/);
    expect(nova).toMatch(/Gain that much <span[^>]*combat-stat-badge--power[^>]*><span class="sr-only"> power/);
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
    expect(html).toMatch(/class="combat-messages"><div[^>]*role="status"[^>]*>Select 1 rune to destroy\.<\/div>/);
    expect(targets).toEqual([{ row: 0, column: 0 }, { row: 0, column: 2 }]);
    expect(html.match(/aria-label="Destroy at row \d+, column \d+"/g)).toHaveLength(targets.length);
    expect(html.match(/<table.*?<\/table>/)?.[0]).not.toContain('tabindex="0"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>End Turn<\/button>/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>DRAW /);

    const choice = applyMatchCommand(pending, { type: 'select-target', seat: 'player', position: targets[0] }, catalog, () => 0);
    const resolved = renderCombat(choice);
    expect(resolved).not.toContain('Select 1 rune to destroy.');
    expect(resolved).toContain('Shadowbolt (R1 C1) was destroyed by Lightning Bolt.');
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

    for (let draws = 0; draws < 2; draws += 1) dispatch({ type: 'draw-card', seat: 'player' });
    const spent = renderCombat(store.getState().match);
    expect(spent).toMatch(/>Focus<\/dt><dd><span class="sr-only" aria-live="polite">0<\/span>/);
    expect(spent).toMatch(/<button[^>]*disabled=""[^>]*>DRAW /);
    expect(spent).toContain('title="End turn"');
  });
});
