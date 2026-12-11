import type { BoardPosition, CombatLogEntry, MatchSeat, PlacedCard, SharedMatch } from '../../../types/sharedCombat';

type TurnState = Pick<SharedMatch, 'board' | 'sides'>;

interface PlaybackFrame extends TurnState {
  delay: number;
  attacking: boolean;
}

export interface CombatPlayback {
  frames: PlaybackFrame[];
  handoffDelay: number;
}

function updateRune(board: TurnState['board'], { row, column }: BoardPosition, cell: PlacedCard | null) {
  const rows = [...board];
  const cells = [...rows[row]];
  cells[column] = cell;
  rows[row] = cells;
  return rows;
}

export function getTurnPlayback(
  before: SharedMatch, events: CombatLogEntry['events'], eventDelays: ReadonlyMap<string, number>,
  handoffDelay: number, positions: ReadonlyMap<string, BoardPosition>,
) {
  let { board, sides } = before;
  let attacking = false;
  const frames = new Map<number, PlaybackFrame>([[0, { delay: 0, board, sides, attacking }]]);
  const hands: Record<MatchSeat, string[]> = {
    player: [...sides.player.hand], opponent: [...sides.opponent.hand],
  };

  // The committed match is authoritative. Replay only the visible intermediate changes in its log.
  let delay = 0;
  for (const event of events) {
    delay = Math.max(delay, eventDelays.get(event.id) ?? 0);
    if (delay >= handoffDelay) break;
    switch (event.type) {
      case 'attack-committed':
        attacking = event.power > 0;
        break;
      case 'card-returned':
        if (event.destination === 'hand') hands[event.owner].push(event.cardId);
        board = updateRune(board, event.position, null);
        break;
      case 'card-removed':
        board = updateRune(board, event.position, null);
        break;
      case 'power-changed': {
        const position = positions.get(event.cardId);
        const cell = position && board[position.row][position.column];
        if (position && cell?.cardId === event.cardId) board = updateRune(board, position, { ...cell, power: event.power });
        break;
      }
      case 'shield-granted': {
        if (!('cardId' in event)) continue;
        const cell = board[event.position.row][event.position.column];
        if (cell?.cardId === event.cardId) board = updateRune(board, event.position, { ...cell, shield: event.shield });
        break;
      }
      case 'health-healed':
        sides = { ...sides, [event.seat]: { ...sides[event.seat], health: event.healthLeft } };
        break;
      case 'health-damaged':
        sides = { ...sides, [event.defender]: { ...sides[event.defender], health: event.healthLeft } };
        break;
      case 'focus-changed':
        sides = { ...sides, [event.seat]: { ...sides[event.seat], focus: event.focus } };
        break;
      default:
        continue;
    }
    frames.set(delay, { delay, board, sides, attacking });
  }
  return { frames: [...frames.values()], hands, handoffDelay };
}

export type TurnPlayback = ReturnType<typeof getTurnPlayback>;

export function getCastPlayback(
  after: SharedMatch, events: CombatLogEntry['events'], eventDelays: ReadonlyMap<string, number>,
  landingDelay: number, positions: ReadonlyMap<string, BoardPosition>, handoffDelay: number,
): CombatPlayback | null {
  const delayed = events.map((event) => ({ event, delay: eventDelays.get(event.id) ?? 0 }))
    .filter(({ delay }) => delay > landingDelay).sort((a, b) => b.delay - a.delay);
  let { board, sides } = after;
  const frames = new Map<number, PlaybackFrame>();

  // Start from the committed board and undo the visible changes that should wait for impact.
  for (const { event, delay } of delayed) {
    const frame = { delay, board, sides, attacking: false };
    if (event.type === 'power-changed' || (event.type === 'shield-granted' && 'cardId' in event)) {
      const position = event.type === 'power-changed' ? positions.get(event.cardId) : event.position;
      const cell = position && board[position.row][position.column];
      if (!position || cell?.cardId !== event.cardId) continue;
      const stat = event.type === 'power-changed' ? 'power' : 'shield';
      board = updateRune(board, position, { ...cell, [stat]: cell[stat] - event.amount });
    } else if (event.type === 'health-healed' || event.type === 'health-damaged') {
      const seat = event.type === 'health-healed' ? event.seat : event.defender;
      const health = sides[seat].health + (event.type === 'health-healed' ? -event.amount : event.amount);
      sides = { ...sides, [seat]: { ...sides[seat], health } };
    } else {
      continue;
    }
    if (!frames.has(delay)) frames.set(delay, frame);
  }
  if (!frames.size) return null;
  const first = { delay: 0, board, sides, attacking: false };
  return { frames: [first, ...Array.from(frames.values()).reverse()], handoffDelay };
}
