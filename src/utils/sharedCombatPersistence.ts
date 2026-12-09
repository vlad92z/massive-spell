import type { SharedMatch } from '../types/sharedCombat';
import type { DisciplineDraft } from './disciplineDraft';
import { SHARED_COMBAT_CATALOG as catalog } from './sharedCombatCatalog';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isInteger(value: unknown, min = 0): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min;
}

export function isIdList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((id) => typeof id === 'string');
}

const seats = ['player', 'opponent'] as const;
const disciplines = new Set(catalog.disciplines.map(({ id }) => id));
const isSeat = (value: unknown) => value === 'player' || value === 'opponent';
const hasCard = (id: unknown): id is string => typeof id === 'string' && Object.hasOwn(catalog.cards, id);

export function isSavedDraft(draft: unknown): draft is DisciplineDraft {
  if (!isRecord(draft) || (draft.activeSeat !== null && draft.activeSeat !== 'player') || !isRecord(draft.rules)) return false;
  const { schedule, quotas } = draft.rules;
  if (!Array.isArray(schedule) || !isRecord(quotas) || !schedule.every((step) => isRecord(step)
    && (step.seat === 'player' || step.seat === 'opponent') && isInteger(step.count, 1))) return false;
  for (const field of [draft.pools, draft.forced, draft.blocked, draft.picked]) {
    if (!isRecord(field) || !seats.every((seat) => {
      const ids = field[seat];
      return isIdList(ids) && ids.every((id) => disciplines.has(id));
    })) return false;
  }
  return seats.every((seat) => isInteger(quotas[seat], 1)
    && schedule.filter((step) => step.seat === seat).reduce((count, step) => count + step.count, 0) === quotas[seat]);
}

function isLogEvent(event: unknown, cards: Record<string, unknown>, rows: number, columns: number): boolean {
  if (!isRecord(event) || typeof event.id !== 'string' || typeof event.type !== 'string') return false;
  const card = (id: unknown) => typeof id === 'string' && Object.hasOwn(cards, id);
  const { position } = event;
  const onBoard = isRecord(position) && isInteger(position.row) && position.row < rows
    && isInteger(position.column) && position.column < columns;
  switch (event.type) {
    case 'card-played':
      return card(event.cardId) && onBoard;
    case 'shield-absorbed':
      return isInteger(event.amount, 1) && isInteger(event.shieldLeft)
        && (event.defender === undefined ? card(event.cardId) && onBoard : isSeat(event.defender));
    case 'shield-granted':
      return isInteger(event.amount, 1) && isInteger(event.shield)
        && (event.seat === undefined ? card(event.cardId) && onBoard : isSeat(event.seat));
    case 'shield-lost':
      return isSeat(event.seat) && isInteger(event.amount, 1) && isInteger(event.shield);
    case 'card-removed':
      return card(event.cardId) && onBoard && (event.sourceId === undefined || card(event.sourceId));
    case 'effect-triggered':
      return card(event.cardId) && onBoard
        && ['cast', 'start-turn', 'end-turn', 'overload', 'discard', 'shield-gained', 'life-destroyed', 'friendly-play'].includes(String(event.trigger));
    case 'card-returned':
      return card(event.cardId) && onBoard && isSeat(event.owner);
    case 'power-changed':
      return card(event.cardId) && isInteger(event.amount, Number.MIN_SAFE_INTEGER);
    case 'focus-changed':
      return isSeat(event.seat) && isInteger(event.amount, Number.MIN_SAFE_INTEGER) && isInteger(event.focus);
    case 'no-destroy-targets':
    case 'no-effect-targets':
      return card(event.cardId);
    case 'cards-drawn':
    case 'cards-discarded':
    case 'self-damage-committed':
    case 'health-healed':
      return isSeat(event.seat);
    case 'health-damaged':
      return isSeat(event.defender);
    case 'attack-committed':
      return isSeat(event.defender) && (event.contributors === undefined || (Array.isArray(event.contributors)
        && event.contributors.every((entry) => isRecord(entry) && card(entry.cardId)
          && isInteger(entry.power, Number.MIN_SAFE_INTEGER))));
    case 'attack-skipped':
      return true;
    case 'match-ended':
      return isRecord(event.result) && (event.result.winner === null || isSeat(event.result.winner));
    default:
      return false;
  }
}

export function isSavedMatch(match: unknown, finished = false): match is SharedMatch {
  if (!isRecord(match) || !isRecord(match.rules) || !isRecord(match.cards) || !isRecord(match.sides)
    || !isInteger(match.completedTurns)) return false;
  const start = match.balanceStart;
  if (start !== undefined && (!isRecord(start) || !isInteger(start.seed) || start.seed >= 2 ** 32
    || typeof start.catalogVersion !== 'string')) return false;
  if (finished) {
    if (!isRecord(match.result) || match.result.reason !== 'health' || match.result.winner !== 'player'
      || (match.activeSeat !== 'player' && match.activeSeat !== 'opponent') || match.pendingTarget !== null) return false;
  } else if (!isSeat(match.activeSeat) || match.result !== null) return false;
  const { rules, cards, sides } = match;
  if (![rules.rows, rules.columns, rules.roundLimit, rules.handLimit].every((value) => isInteger(value, 1))
    || !isInteger(rules.openingHandSize) || typeof rules.skipOpeningAttack !== 'boolean'
    || (rules.firstTurnFocus !== undefined && !isInteger(rules.firstTurnFocus))
    || (rules.firstSeat !== 'player' && rules.firstSeat !== 'opponent')
    || !['draw', 'defeat'].includes(String(rules.timeoutOutcome))
    || !['draw', 'defeat'].includes(String(rules.simultaneousDefeatOutcome))) return false;

  if (!Object.entries(cards).every(([id, card]) => isRecord(card) && card.id === id && hasCard(card.definitionId)
    && (card.owner === 'player' || card.owner === 'opponent'))) return false;
  const seen = new Set<string>();
  function assign(id: unknown, seat?: string) {
    if (typeof id !== 'string' || !Object.hasOwn(cards, id) || seen.has(id)) return false;
    const card = cards[id];
    if (!isRecord(card) || (seat !== undefined && card.owner !== seat)) return false;
    seen.add(id);
    return true;
  }
  for (const seat of seats) {
    const side = sides[seat];
    if (!isRecord(side) || typeof side.name !== 'string' || !isInteger(side.health, finished && seat === 'opponent' ? 0 : 1)
      || !isInteger(side.maxHealth, side.health) || !isInteger(side.focus) || !isInteger(side.shield) || !isIdList(side.draftedDisciplines)
      || side.draftedDisciplines.length !== 3 || !side.draftedDisciplines.every((id) => disciplines.has(id))
      || ![side.hand, side.drawPile, side.discardPile].every((zone) => isIdList(zone) && zone.every((id) => assign(id, seat)))) return false;
  }
  if (!Array.isArray(match.board) || match.board.length !== rules.rows || !match.board.every((row) =>
    Array.isArray(row) && row.length === rules.columns && row.every((cell) => cell === null
      || (isRecord(cell) && isInteger(cell.power, Number.MIN_SAFE_INTEGER) && cell.shield === undefined && assign(cell.cardId))))
    || seen.size !== Object.keys(cards).length) return false;

  const eventIds = new Set<string>();
  const { rows, columns } = rules;
  if (!isInteger(rows, 1) || !isInteger(columns, 1)) return false;
  if (!Array.isArray(match.combatLog) || !match.combatLog.every((entry) => isRecord(entry)
    && (entry.seat === 'player' || entry.seat === 'opponent') && isInteger(entry.turn, 1)
    && ['place-card', 'draw-card', 'select-target', 'end-turn', 'start-turn'].includes(String(entry.action))
    && Array.isArray(entry.events) && entry.events.every((event) => {
      if (!isRecord(event) || typeof event.id !== 'string' || eventIds.has(event.id)
        || !isLogEvent(event, cards, rows, columns)) return false;
      eventIds.add(event.id);
      return true;
    }))) return false;

  const pending = match.pendingTarget;
  if (pending === null) return true;
  if (!isRecord(pending) || pending.seat !== match.activeSeat || !isRecord(pending.effect) || !isRecord(pending.origin)
    || !isInteger(pending.origin.row) || pending.origin.row >= match.board.length
    || !isInteger(pending.origin.column) || pending.origin.column >= match.board[pending.origin.row].length
    || typeof pending.sourceId !== 'string' || !Object.hasOwn(cards, pending.sourceId)
    || typeof pending.parentEventId !== 'string' || !eventIds.has(pending.parentEventId)
    || (pending.effect.filter !== undefined && !isRecord(pending.effect.filter))) return false;
  return (pending.kind === 'return' && pending.effect.type === 'return'
      && (pending.effect.selection === undefined || pending.effect.selection === 'manual'))
    || (pending.kind === 'destroy' && pending.effect.type === 'destroy' && pending.effect.selection === 'manual'
      && isInteger(pending.effect.count, 1) && isInteger(pending.remaining, 1) && isInteger(pending.destroyed));
}

