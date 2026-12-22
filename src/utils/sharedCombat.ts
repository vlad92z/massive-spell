import type {
  CastEffect, CombatCatalog, CombatLogEntry, MatchCard, MatchCommand, MatchEntry, MatchResult, MatchRules, MatchSeat, MatchSide,
  PlaceCardCommand, SharedMatch,
} from '../types/sharedCombat';
import { drawMatchCard, shuffleCardIds } from './sharedCombatCards';
import {
  drawRunes, getHealthResult, recordCombatEvent, removeEffectTargets, resolveDiscardPassives, resolveTargetSelection, resolveOverloads,
  resolvePlayPassives, resolveSeatPassives, resolveAttackDamage, triggerMatchEffect, type EffectResolution,
} from './sharedCombatEffects';

import { BASE_FOCUS, canAct, canDrawMatchCard, canPlayFromHand, DEFAULT_MATCH_RULES, DRAW_FOCUS_COST, getBoardPower, getLineControl, LINE_CONTROL_RULES, LINES_TO_WIN, matchesCardTarget, mustPassTurn, PLAY_FOCUS_COST } from './sharedCombatQueries';

export { BASE_FOCUS, canDrawMatchCard, DEFAULT_MATCH_RULES, DRAW_FOCUS_COST, getBoardPower, getBoardShield, getLegalPlacementPositions, PLAY_FOCUS_COST } from './sharedCombatQueries';

function createMatchCards(seat: MatchSeat, { roster, draftedDisciplines }: MatchEntry, catalog: CombatCatalog) {
  const knownDisciplines = new Set(catalog.disciplines.map(({ id }) => id));
  const rosterDisciplines = new Set(roster.disciplines.map(({ disciplineId }) => disciplineId));
  if (roster.disciplines.length !== 6 || rosterDisciplines.size !== 6) {
    throw new Error('A roster must have six distinct Disciplines');
  }
  if (draftedDisciplines.length !== 3 || new Set(draftedDisciplines).size !== 3
    || draftedDisciplines.some((id) => !rosterDisciplines.has(id))) {
    throw new Error('Each side must draft three distinct Disciplines from its roster');
  }

  const rosterCardIds = new Set<string>();
  const cards: MatchCard[] = [];
  for (const { disciplineId, cards: group } of roster.disciplines) {
    if (!knownDisciplines.has(disciplineId) || group.length !== 5) {
      throw new Error('Each roster Discipline must exist and have five cards');
    }
    for (const { id, definitionId } of group) {
      const definition = Object.hasOwn(catalog.cards, definitionId) ? catalog.cards[definitionId] : undefined;
      if (rosterCardIds.has(id) || !definition || definition.disciplineId !== disciplineId) {
        throw new Error('Roster cards must have unique IDs and match their Discipline');
      }
      if (![definition.power, definition.shield].every((stat) => Number.isSafeInteger(stat) && stat >= 0)) {
        throw new Error('Card Power and Shield must be nonnegative integers');
      }
      if (definition.cast) validateEffect(definition.cast, false, Boolean(definition.consume));
      if (definition.passive) validateEffect(definition.passive.effect, true);
      rosterCardIds.add(id);
      if (draftedDisciplines.includes(disciplineId)) cards.push({ id: `${seat}:${id}`, definitionId, owner: seat });
    }
  }
  return cards;
}

function validateEffect(effect: CastEffect, passive = false, consumes = false) {
  if (effect.type === 'destroy-self' || effect.type === 'destroy-lowest-power' || effect.type === 'return-self' || effect.type === 'power-per-ally-self-damage'
    || effect.type === 'power-per-adjacent-self-damage' || effect.type === 'scorch-fire' || effect.type === 'return-highest-enemy') return;
  if (effect.type === 'self-damage' && (effect.amount === 'source-power' || effect.amount === 'source-stats')) {
    if (!passive) throw new Error('Source Power damage requires a passive');
    return;
  }
  if ((effect.type === 'self-damage' || effect.type === 'grant-shield') && effect.amount === 'consumed-power') {
    if (passive || !consumes) throw new Error('Consumed Power damage requires a Consume Cast');
    return;
  }
  if (effect.type === 'heal' && (effect.amount === 'source-power' || effect.amount === 'source-stats')) {
    if (passive) throw new Error('Source Power healing requires a Cast');
    return;
  }
  if (effect.type === 'destroy') {
    if ((passive && effect.selection === 'manual') || !Number.isSafeInteger(effect.powerPerDestroyed ?? 0)
      || (effect.selection !== 'all' && (!Number.isSafeInteger(effect.count) || effect.count <= 0))) {
      throw new Error('Invalid Destroy effect');
    }
  } else if (effect.type === 'return') {
    if (passive && effect.selection !== 'random') throw new Error('A passive Return must select its target automatically');
  } else if (typeof effect.amount !== 'number' || !Number.isSafeInteger(effect.amount)
    || (effect.type === 'change-focus' ? effect.amount === 0 : effect.type !== 'gain-power' && effect.amount <= 0)) {
    throw new Error('Invalid effect amount');
  }
}

function createSide(entry: MatchEntry, shuffledCards: string[], openingHandSize: number, focus: number): MatchSide {
  return {
    name: entry.roster.name,
    health: entry.roster.maxHealth,
    maxHealth: entry.roster.maxHealth,
    focus,
    draftedDisciplines: [...entry.draftedDisciplines],
    hand: shuffledCards.slice(0, openingHandSize),
    drawPile: shuffledCards.slice(openingHandSize),
    discardPile: [],
  };
}

export function createSharedMatch(
  entries: Readonly<Record<MatchSeat, MatchEntry>>,
  catalog: CombatCatalog,
  random: () => number,
  overrides: Partial<MatchRules> = {},
): SharedMatch {
  const rules = { ...DEFAULT_MATCH_RULES, ...(overrides.objective === 'line-control' ? LINE_CONTROL_RULES : {}), ...overrides };
  if (![rules.rows, rules.columns, rules.roundLimit, rules.handLimit,
    entries.player.roster.maxHealth, entries.opponent.roster.maxHealth,
  ].every((number) => Number.isSafeInteger(number) && number > 0)
    || !Number.isSafeInteger(rules.firstTurnFocus) || rules.firstTurnFocus < 0
    || !Number.isSafeInteger(rules.openingHandSize) || rules.openingHandSize < 0
    || rules.openingHandSize > rules.handLimit) {
    throw new Error('Invalid match dimensions, Focus, health, or limits');
  }

  if (entries.player.draftedDisciplines.some((id) => entries.opponent.draftedDisciplines.includes(id))) {
    throw new Error('Each drafted Discipline is exclusive to one side');
  }
  const playerCards = createMatchCards('player', entries.player, catalog);
  const opponentCards = createMatchCards('opponent', entries.opponent, catalog);
  const lineControl = rules.objective === 'line-control'
    ? { previousPassWasQuiet: false, boardChangedAtStart: false } : undefined;
  const startingFocus = (seat: MatchSeat) => lineControl ? 0 : seat === rules.firstSeat ? rules.firstTurnFocus : BASE_FOCUS;
  const sides = {
    player: createSide(entries.player, shuffleCardIds(playerCards.map(({ id }) => id), random), rules.openingHandSize, startingFocus('player')),
    opponent: createSide(entries.opponent, shuffleCardIds(opponentCards.map(({ id }) => id), random), rules.openingHandSize, startingFocus('opponent')),
  };
  const match: SharedMatch = {
    rules,
    ...(lineControl && { lineControl }),
    activeSeat: rules.firstSeat,
    completedTurns: 0,
    result: null,
    combatLog: [],
    pendingTarget: null,
    sides,
    cards: Object.fromEntries([...playerCards, ...opponentCards].map((card) => [card.id, card])),
    board: Array.from({ length: rules.rows }, () => Array.from({ length: rules.columns }, () => null)),
  };
  return lineControl ? startLineControlTurn(match, catalog, random, false) : match;
}

export function placeMatchCard(
  match: SharedMatch, { seat, cardId, position }: PlaceCardCommand, catalog: CombatCatalog, random: () => number,
  preview = false,
): SharedMatch {
  const { row, column } = position;
  if (!canPlayFromHand(match, seat, cardId) || !Number.isInteger(row) || !Number.isInteger(column)) return match;
  const target = match.board[row]?.[column];
  if (target === undefined) return match;
  const definition = catalog.cards[match.cards[cardId].definitionId];
  if (definition.consume ? !matchesCardTarget(match, seat, position, definition.consume, catalog) : target !== null) return match;

  const resolution = createEffectResolution(match, catalog, random, preview);
  const playEventId = recordCombatEvent(resolution, { type: 'card-played', cardId, position });
  const batch = target ? removeEffectTargets(match, [position], 'consume', resolution, playEventId, cardId) : null;
  const afterConsume = batch?.match ?? match;
  const board = [...afterConsume.board];
  const cells = [...board[row]];
  const absorbedPower = target?.power ?? 0;
  const power = definition.power + absorbedPower;
  const absorbedShield = target?.shield ?? 0;
  const shield = definition.shield + absorbedShield;
  cells[column] = { cardId, power, shield };
  board[row] = cells;
  if (absorbedPower > 0) recordCombatEvent(resolution, {
    type: 'power-changed', cardId, amount: absorbedPower, power, parentEventId: playEventId,
  });

  if (absorbedShield > 0) recordCombatEvent(resolution, {
    type: 'shield-granted', cardId, position, amount: absorbedShield, shield, parentEventId: playEventId,
  });

  const side = afterConsume.sides[seat];
  const placed = {
    ...afterConsume,
    board,
    sides: { ...afterConsume.sides, [seat]: {
      ...side, focus: match.lineControl ? 0 : side.focus - PLAY_FOCUS_COST, hand: side.hand.filter((id) => id !== cardId),
    } },
  };
  const afterOverloads = batch ? resolveOverloads(placed, batch.removed, resolution) : placed;
  const afterPlay = resolvePlayPassives(afterOverloads, seat, shield, resolution, playEventId);
  const cast = definition.cast && 'amount' in definition.cast && definition.cast.amount === 'consumed-power'
    ? { ...definition.cast, amount: Math.max(0, absorbedPower) }
    : definition.cast?.type === 'heal' && (definition.cast.amount === 'source-power' || definition.cast.amount === 'source-stats')
      ? { type: 'heal' as const, amount: (afterPlay.board[row][column]?.power ?? 0) + (definition.cast.amount === 'source-stats' ? afterPlay.board[row][column]?.shield ?? 0 : 0) }
      : definition.cast;
  const resolved = cast && !getHealthResult(afterPlay) && afterPlay.board[row][column]?.cardId === cardId
    ? triggerMatchEffect(afterPlay, { seat, sourceId: cardId, origin: position }, cast, 'cast', resolution, playEventId)
    : afterPlay;
  const logged = withCombatLog(finishIfDefeated(resolved, resolution), seat, 'place-card', resolution);
  return logged.lineControl && !logged.pendingTarget
    ? finishLineControlTurn(logged, catalog, random, preview, false) : logged;
}

function createEffectResolution(match: SharedMatch, catalog: CombatCatalog, random: () => number, preview: boolean): EffectResolution {
  return { catalog, random, actionNumber: match.combatLog.length + 1, events: [], preview };
}

function withCombatLog(
  match: SharedMatch, seat: MatchSeat, action: CombatLogEntry['action'], resolution: EffectResolution, turn = match.completedTurns + 1,
): SharedMatch {
  if (resolution.events.length === 0) return match;
  const events = resolution.events.map((event, index) => ({ ...event, id: `${resolution.actionNumber}.${index + 1}` }));
  return { ...match, combatLog: [...match.combatLog, { turn, seat, action, events }] };
}

function finishIfDefeated(match: SharedMatch, resolution: EffectResolution): SharedMatch {
  const result = getHealthResult(match);
  if (!result) return match;
  recordCombatEvent(resolution, { type: 'match-ended', result });
  return { ...match, result, pendingTarget: null };
}

function drawOnTurn(match: SharedMatch, seat: MatchSeat, catalog: CombatCatalog, random: () => number, preview: boolean): SharedMatch {
  if (!canDrawMatchCard(match, seat)) return match;
  const side = match.sides[seat];
  const drawn = drawMatchCard(side, match.rules.handLimit, random);
  const resolution = createEffectResolution(match, catalog, random, preview);
  const overflow = side.hand.length === drawn.hand.length ? 1 : 0;
  const drawEventId = recordCombatEvent(resolution, { type: 'cards-drawn', seat, amount: 1, overflow });
  const afterDraw = { ...match, sides: { ...match.sides, [seat]: { ...drawn, focus: side.focus - DRAW_FOCUS_COST } } };
  return withCombatLog(resolveDiscardPassives(afterDraw, overflow, resolution, drawEventId), seat, 'draw-card', resolution);
}

function startLineControlTurn(match: SharedMatch, catalog: CombatCatalog, random: () => number, preview: boolean): SharedMatch {
  const seat = match.activeSeat;
  const resolution = createEffectResolution(match, catalog, random, preview);
  const drawn = drawRunes(match, seat, 1, resolution);
  const ready = resolveSeatPassives(drawn, seat, 'start-turn', resolution);
  return withCombatLog({
    ...ready, lineControl: { ...match.lineControl!, boardChangedAtStart: ready.board !== match.board },
  }, seat, 'start-turn', resolution);
}

function finishLineControlTurn(
  match: SharedMatch, catalog: CombatCatalog, random: () => number, preview: boolean, passed: boolean,
): SharedMatch {
  const seat = match.activeSeat;
  const resolution = createEffectResolution(match, catalog, random, preview);
  if (passed) recordCombatEvent(resolution, { type: 'turn-passed' });
  const ready = resolveSeatPassives(match, seat, 'end-turn', resolution);
  const completedTurns = match.completedTurns + 1;
  const quietPass = passed && !match.lineControl!.boardChangedAtStart && match.board === ready.board;
  const { points } = getLineControl(ready);
  const leader = points.player === points.opponent ? null : points.player > points.opponent ? 'player' : 'opponent';
  let result: MatchResult | null = null;
  if (leader && points[leader] >= LINES_TO_WIN) result = { reason: 'line-control', winner: leader };
  else if (quietPass && match.lineControl!.previousPassWasQuiet) result = { reason: 'stalemate', winner: leader };
  else if (completedTurns >= match.rules.roundLimit * 2) result = { reason: 'timeout', winner: leader };
  if (result) recordCombatEvent(resolution, { type: 'match-ended', result });

  const logged = withCombatLog({
    ...ready, completedTurns, result, lineControl: { previousPassWasQuiet: quietPass, boardChangedAtStart: false },
  }, seat, 'end-turn', resolution, completedTurns);
  if (result) return logged;

  const activeSeat = seat === 'player' ? 'opponent' : 'player';
  return startLineControlTurn({ ...logged, activeSeat }, catalog, random, preview);
}

function endMatchTurn(match: SharedMatch, seat: MatchSeat, catalog: CombatCatalog, random: () => number, preview: boolean): SharedMatch {
  if (!canAct(match, seat)) return match;

  const defender = seat === 'player' ? 'opponent' : 'player';
  const resolution = createEffectResolution(match, catalog, random, preview);
  const afterPassives = resolveSeatPassives(match, seat, 'end-turn', resolution);
  const skipAttack = match.completedTurns === 0 && match.rules.skipOpeningAttack;
  const completedTurns = match.completedTurns + 1;
  let afterAttack = afterPassives;
  if (!getHealthResult(afterPassives)) {
    if (skipAttack) recordCombatEvent(resolution, { type: 'attack-skipped' });
    else if (preview) afterAttack = resolveAttackDamage(afterPassives, defender, getBoardPower(afterPassives, seat), resolution, 'preview');
    else {
      const contributors = afterPassives.board.flat().flatMap((cell) => (
        cell && afterPassives.cards[cell.cardId].owner === seat ? [{ cardId: cell.cardId, power: cell.power }] : []
      ));
      const power = contributors.reduce((total, rune) => total + rune.power, 0);
      const attackEventId = recordCombatEvent(resolution, { type: 'attack-committed', defender, power, contributors });
      afterAttack = resolveAttackDamage(afterPassives, defender, power, resolution, attackEventId);
    }
  }

  let ended = finishIfDefeated(afterAttack, resolution);
  if (!ended.result && completedTurns / 2 >= match.rules.roundLimit) {
    const winner = match.rules.timeoutOutcome === 'draw' ? null : 'opponent';
    const result: MatchResult = { reason: 'timeout', winner };
    recordCombatEvent(resolution, { type: 'match-ended', result });
    ended = { ...ended, result };
  }
  const logged = withCombatLog({ ...ended, completedTurns }, seat, 'end-turn', resolution, completedTurns);
  if (logged.result) return logged;

  const incoming: SharedMatch = {
    ...logged,
    activeSeat: defender,
    sides: { ...logged.sides, [seat]: { ...logged.sides[seat], focus: BASE_FOCUS } },
  };
  const startResolution = createEffectResolution(incoming, catalog, random, preview);
  const ready = resolveSeatPassives(incoming, defender, 'start-turn', startResolution);
  return withCombatLog(finishIfDefeated(ready, startResolution), defender, 'start-turn', startResolution);
}

export function applyMatchCommand(
  match: SharedMatch, command: MatchCommand, catalog: CombatCatalog, random: () => number, mode: 'live' | 'preview' = 'live',
): SharedMatch {
  const preview = mode === 'preview';
  switch (command.type) {
    case 'place-card': return placeMatchCard(match, command, catalog, random, preview);
    case 'draw-card': return drawOnTurn(match, command.seat, catalog, random, preview);
    case 'end-turn': {
      if (!match.lineControl) return endMatchTurn(match, command.seat, catalog, random, preview);
      return mustPassTurn(match, command.seat, catalog)
        ? finishLineControlTurn(match, catalog, random, preview, true) : match;
    }
    case 'select-target': {
      const resolution = createEffectResolution(match, catalog, random, preview);
      const selected = resolveTargetSelection(match, command.seat, command.position, resolution);
      const logged = withCombatLog(finishIfDefeated(selected, resolution), command.seat, 'select-target', resolution);
      return selected !== match && logged.lineControl && !logged.pendingTarget
        ? finishLineControlTurn(logged, catalog, random, preview, false) : logged;
    }
  }
}
