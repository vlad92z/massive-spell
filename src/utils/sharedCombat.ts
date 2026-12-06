import type {
  BoardPosition, CombatCatalog, MatchCard, MatchEntry, MatchRules, MatchSeat, MatchSide,
  PlaceCardCommand, SharedMatch,
} from '../types/sharedCombat';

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
      rosterCardIds.add(id);
      if (draftedDisciplines.includes(disciplineId)) cards.push({ id: `${seat}:${id}`, definitionId, owner: seat });
    }
  }
  return cards;
}

function shuffleCardIds(cards: readonly MatchCard[], random: () => number): string[] {
  const ids = cards.map(({ id }) => id);
  for (let index = ids.length - 1; index > 0; index -= 1) {
    const roll = random();
    if (!(roll >= 0 && roll < 1)) throw new Error('Random draws must be in [0, 1)');
    const otherIndex = Math.floor(roll * (index + 1));
    [ids[index], ids[otherIndex]] = [ids[otherIndex], ids[index]];
  }
  return ids;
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
  return {
    rules,
    activeSeat: rules.firstSeat,
    sides: {
      player: createSide(entries.player, shuffleCardIds(playerCards, random), rules.openingHandSize),
      opponent: createSide(entries.opponent, shuffleCardIds(opponentCards, random), rules.openingHandSize),
    },
    cards: Object.fromEntries([...playerCards, ...opponentCards].map((card) => [card.id, card])),
    board: Array.from({ length: rules.rows }, () => Array.from({ length: rules.columns }, () => null)),
  };
}

function canPlayFromHand(match: SharedMatch, seat: MatchSeat, cardId: string): boolean {
  return match.activeSeat === seat && match.cards[cardId]?.owner === seat && match.sides[seat].hand.includes(cardId);
}

export function getLegalPlacementPositions(match: SharedMatch, seat: MatchSeat, cardId: string): BoardPosition[] {
  if (!canPlayFromHand(match, seat, cardId)) return [];
  return match.board.flatMap((cells, row) => cells.flatMap((cell, column) => cell === null ? [{ row, column }] : []));
}

export function getBoardPower(match: SharedMatch, seat: MatchSeat): number {
  return match.board.flat().reduce((total, cell) => (
    cell && match.cards[cell.cardId]?.owner === seat ? total + cell.power : total
  ), 0);
}

export function placeMatchCard(match: SharedMatch, { seat, cardId, position }: PlaceCardCommand, catalog: CombatCatalog): SharedMatch {
  const { row, column } = position;
  if (!canPlayFromHand(match, seat, cardId) || !Number.isInteger(row) || !Number.isInteger(column)
    || match.board[row]?.[column] !== null) return match;

  const definition = catalog.cards[match.cards[cardId].definitionId];
  const board = [...match.board];
  const cells = [...board[row]];
  cells[column] = { cardId, power: definition.power, shield: definition.shield };
  board[row] = cells;

  const side = match.sides[seat];
  return {
    ...match,
    board,
    sides: { ...match.sides, [seat]: { ...side, hand: side.hand.filter((id) => id !== cardId) } },
  };
}
