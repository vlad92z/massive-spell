import type {
  BoardPosition, CombatCatalog, CombatLogEvent, MatchCard, MatchCommand, MatchEntry, MatchResult, MatchRules, MatchSeat, MatchSide,
  PlaceCardCommand, SharedMatch,
} from '../types/sharedCombat';
import { allocateSharedBoardShields } from './shield';
import { matchesCardTarget, removeEffectTargets, resolveCastEffect, resolveDestroySelection } from './sharedCombatEffects';

export const DEFAULT_MATCH_RULES: Readonly<MatchRules> = {
  rows: 4,
  columns: 4,
  firstSeat: 'player',
  openingHandSize: 2,
  handLimit: 6,
  skipOpeningAttack: true,
  roundLimit: 40,
  timeoutOutcome: 'defeat',
};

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
      const { cast } = definition;
      if (cast?.type === 'destroy' && ((cast.selection !== 'all' && (!Number.isSafeInteger(cast.count) || cast.count <= 0))
        || !Number.isSafeInteger(cast.powerPerDestroyed ?? 0))) throw new Error('Invalid Destroy effect');
      if (cast?.type === 'gain-power' && !Number.isSafeInteger(cast.amount)) throw new Error('Invalid Power effect');
      rosterCardIds.add(id);
      if (draftedDisciplines.includes(disciplineId)) cards.push({ id: `${seat}:${id}`, definitionId, owner: seat });
    }
  }
  return cards;
}

function shuffleCardIds(cardIds: readonly string[], random: () => number): string[] {
  const ids = [...cardIds];
  for (let index = ids.length - 1; index > 0; index -= 1) {
    const roll = random();
    if (!(roll >= 0 && roll < 1)) throw new Error('Random draws must be in [0, 1)');
    const otherIndex = Math.floor(roll * (index + 1));
    [ids[index], ids[otherIndex]] = [ids[otherIndex], ids[index]];
  }
  return ids;
}

function drawTurnCard(side: MatchSide, handLimit: number, random: () => number): MatchSide {
  if (side.drawPile.length === 0 && side.discardPile.length === 0) return side;

  const recycle = side.drawPile.length === 0;
  const [cardId, ...drawPile] = recycle ? shuffleCardIds(side.discardPile, random) : side.drawPile;
  const discardPile = recycle ? [] : side.discardPile;
  return side.hand.length < handLimit
    ? { ...side, drawPile, discardPile, hand: [...side.hand, cardId] }
    : { ...side, drawPile, discardPile: [...discardPile, cardId] };
}

function createSide(entry: MatchEntry, shuffledCards: string[], openingHandSize: number): MatchSide {
  return {
    name: entry.roster.name,
    health: entry.roster.maxHealth,
    maxHealth: entry.roster.maxHealth,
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
  const rules = { ...DEFAULT_MATCH_RULES, ...overrides };
  if (![rules.rows, rules.columns, rules.roundLimit, rules.handLimit,
    entries.player.roster.maxHealth, entries.opponent.roster.maxHealth,
  ].every((number) => Number.isSafeInteger(number) && number > 0)
    || !Number.isSafeInteger(rules.openingHandSize) || rules.openingHandSize < 0
    || rules.openingHandSize > rules.handLimit) {
    throw new Error('Invalid match dimensions, health, or limits');
  }

  if (entries.player.draftedDisciplines.some((id) => entries.opponent.draftedDisciplines.includes(id))) {
    throw new Error('Each drafted Discipline is exclusive to one side');
  }
  const playerCards = createMatchCards('player', entries.player, catalog);
  const opponentCards = createMatchCards('opponent', entries.opponent, catalog);
  const sides = {
    player: createSide(entries.player, shuffleCardIds(playerCards.map(({ id }) => id), random), rules.openingHandSize),
    opponent: createSide(entries.opponent, shuffleCardIds(opponentCards.map(({ id }) => id), random), rules.openingHandSize),
  };
  sides[rules.firstSeat] = drawTurnCard(sides[rules.firstSeat], rules.handLimit, random);
  return {
    rules,
    activeSeat: rules.firstSeat,
    completedTurns: 0,
    result: null,
    combatLog: [],
    pendingDestroy: null,
    sides,
    cards: Object.fromEntries([...playerCards, ...opponentCards].map((card) => [card.id, card])),
    board: Array.from({ length: rules.rows }, () => Array.from({ length: rules.columns }, () => null)),
  };
}

function canPlayFromHand(match: SharedMatch, seat: MatchSeat, cardId: string): boolean {
  return match.result === null && match.pendingDestroy === null && match.activeSeat === seat
    && match.cards[cardId]?.owner === seat && match.sides[seat].hand.includes(cardId);
}

export function getLegalPlacementPositions(match: SharedMatch, seat: MatchSeat, cardId: string, catalog: CombatCatalog): BoardPosition[] {
  if (!canPlayFromHand(match, seat, cardId)) return [];
  const { consume } = catalog.cards[match.cards[cardId].definitionId];
  return match.board.flatMap((cells, row) => cells.flatMap((cell, column) => {
    const position = { row, column };
    return (consume ? matchesCardTarget(match, seat, position, consume, catalog) : cell === null) ? [position] : [];
  }));
}

export function getBoardPower(match: SharedMatch, seat: MatchSeat): number {
  return match.board.flat().reduce((total, cell) => (
    cell && match.cards[cell.cardId]?.owner === seat ? total + cell.power : total
  ), 0);
}

export function placeMatchCard(
  match: SharedMatch, { seat, cardId, position }: PlaceCardCommand, catalog: CombatCatalog, random: () => number,
): SharedMatch {
  const { row, column } = position;
  if (!canPlayFromHand(match, seat, cardId) || !Number.isInteger(row) || !Number.isInteger(column)) return match;
  const target = match.board[row]?.[column];
  if (target === undefined) return match;
  const definition = catalog.cards[match.cards[cardId].definitionId];
  if (definition.consume ? !matchesCardTarget(match, seat, position, definition.consume, catalog) : target !== null) return match;

  const events: CombatLogEvent[] = [{ type: 'card-played', cardId, position }];
  const afterConsume = target ? removeEffectTargets(match, [position], cardId, 'consume', events) : match;
  const board = [...afterConsume.board];
  const cells = [...board[row]];
  const absorbedPower = target?.power ?? 0;
  const power = definition.power + absorbedPower;
  cells[column] = { cardId, power, shield: definition.shield };
  board[row] = cells;
  if (absorbedPower > 0) events.push({ type: 'power-changed', cardId, amount: absorbedPower, power });

  const side = afterConsume.sides[seat];
  const placed = {
    ...afterConsume,
    board,
    sides: { ...afterConsume.sides, [seat]: { ...side, hand: side.hand.filter((id) => id !== cardId) } },
  };
  const resolved = definition.cast
    ? resolveCastEffect(placed, { seat, sourceId: cardId, origin: position }, definition.cast, catalog, random, events)
    : placed;
  return withCombatLog(resolved, seat, 'place-card', events);
}

function withCombatLog(match: SharedMatch, seat: MatchSeat, action: MatchCommand['type'], events: CombatLogEvent[]): SharedMatch {
  return { ...match, combatLog: [...match.combatLog, { turn: match.completedTurns + 1, seat, action, events }] };
}

function resolveSharedMatchDamage(match: SharedMatch, defender: MatchSeat, power: number, events: CombatLogEvent[]) {
  const { absorptions, remainingDamage } = allocateSharedBoardShields(match, defender, power);
  events.push(...absorptions);

  const defendingSide = match.sides[defender];
  const discardPile = [...defendingSide.discardPile];
  let board = match.board;
  if (absorptions.length > 0) {
    const nextBoard = board.map((row) => [...row]);
    for (const { cardId, position, shieldLeft } of absorptions) {
      const { row, column } = position;
      const card = nextBoard[row][column]!;
      if (shieldLeft > 0) {
        nextBoard[row][column] = { ...card, shield: shieldLeft };
      } else {
        nextBoard[row][column] = null;
        discardPile.push(cardId);
        events.push({ type: 'card-removed', cardId, position, reason: 'shield-break' });
      }
    }
    board = nextBoard;
  }

  const amount = Math.min(defendingSide.health, remainingDamage);
  const health = defendingSide.health - amount;
  if (amount > 0) events.push({ type: 'health-damaged', defender, amount, healthLeft: health });
  return { board, side: { ...defendingSide, health, discardPile } };
}

function endMatchTurn(match: SharedMatch, seat: MatchSeat, random: () => number): SharedMatch {
  if (match.result || match.pendingDestroy || match.activeSeat !== seat) return match;

  const defender = seat === 'player' ? 'opponent' : 'player';
  const skipAttack = match.completedTurns === 0 && match.rules.skipOpeningAttack;
  const attackPower = skipAttack ? 0 : getBoardPower(match, seat);
  const completedTurns = match.completedTurns + 1;
  const events: CombatLogEvent[] = [skipAttack
    ? { type: 'attack-skipped' }
    : { type: 'attack-committed', defender, power: attackPower }];
  const { board, side } = resolveSharedMatchDamage(match, defender, attackPower, events);
  const sides = { ...match.sides, [defender]: side };

  let result: MatchResult | null = null;
  if (side.health === 0) {
    result = { reason: 'health', winner: seat };
  } else if (completedTurns / 2 >= match.rules.roundLimit) {
    const winner = match.rules.timeoutOutcome === 'draw' ? null : 'opponent';
    result = { reason: 'timeout', winner };
  }

  if (result) events.push({ type: 'match-ended', result });
  else sides[defender] = drawTurnCard(side, match.rules.handLimit, random);

  const activeSeat = result ? seat : defender;
  return {
    ...match, board, sides, completedTurns, result, activeSeat,
    combatLog: [...match.combatLog, { turn: completedTurns, seat, action: 'end-turn', events }],
  };
}

export function applyMatchCommand(match: SharedMatch, command: MatchCommand, catalog: CombatCatalog, random: () => number): SharedMatch {
  switch (command.type) {
    case 'place-card': return placeMatchCard(match, command, catalog, random);
    case 'end-turn': return endMatchTurn(match, command.seat, random);
    case 'select-target': {
      const events: CombatLogEvent[] = [];
      const selected = resolveDestroySelection(match, command.seat, command.position, catalog, events);
      return selected === match ? match : withCombatLog(selected, command.seat, 'select-target', events);
    }
  }
}
