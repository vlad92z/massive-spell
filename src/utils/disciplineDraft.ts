import type { MatchSeat } from '../types/sharedCombat';

type PerSeat<T> = Readonly<Record<MatchSeat, T>>;
type Picks = PerSeat<readonly string[]>;

export interface DraftOverrides {
  forced?: Partial<Picks>;
  blocked?: Partial<Picks>;
}

export interface DraftRules {
  schedule: readonly { seat: MatchSeat; count: number }[];
  quotas: PerSeat<number>;
}

export interface DisciplineDraft {
  rules: DraftRules;
  pools: Picks;
  forced: Picks;
  blocked: Picks;
  picked: Picks;
  activeSeat: MatchSeat | null;
}

const seats: readonly MatchSeat[] = ['player', 'opponent'];

export const STANDARD_DRAFT_RULES: DraftRules = {
  schedule: Array.from({ length: 3 }, () => seats.map((seat) => ({ seat, count: 1 }))).flat(),
  quotas: { player: 3, opponent: 3 },
};

function nextPicker(rules: DraftRules, picked: Picks): MatchSeat | null {
  const filled = { player: picked.player.length, opponent: picked.opponent.length };
  for (const { seat, count } of rules.schedule) {
    if (filled[seat] < count) return seat;
    filled[seat] -= count;
  }
  return null;
}

function available(draft: DisciplineDraft, seat: MatchSeat): string[] {
  return draft.pools[seat].filter((id) => !draft.blocked[seat].includes(id)
    && !draft.picked.player.includes(id) && !draft.picked.opponent.includes(id));
}

function canFinish(draft: DisciplineDraft): boolean {
  const player = draft.rules.quotas.player - draft.picked.player.length;
  const opponent = draft.rules.quotas.opponent - draft.picked.opponent.length;
  const playerOptions = available(draft, 'player');
  const opponentOptions = available(draft, 'opponent');
  // With two seats, individual capacity and the capacity of their union are sufficient.
  return playerOptions.length >= player && opponentOptions.length >= opponent
    && new Set([...playerOptions, ...opponentOptions]).size >= player + opponent;
}

export function createDisciplineDraft(pools: Picks, rules = STANDARD_DRAFT_RULES, overrides: DraftOverrides = {}): DisciplineDraft {
  const totals = { player: 0, opponent: 0 };
  for (const { seat, count } of rules.schedule) {
    if (!Number.isSafeInteger(count) || count < 1) throw new Error('Draft steps must have a positive integer pick count');
    totals[seat] += count;
  }
  const forced = { player: overrides.forced?.player ?? [], opponent: overrides.forced?.opponent ?? [] };
  const blocked = { player: overrides.blocked?.player ?? [], opponent: overrides.blocked?.opponent ?? [] };
  for (const seat of seats) {
    if (!Number.isSafeInteger(rules.quotas[seat]) || rules.quotas[seat] < 1 || totals[seat] !== rules.quotas[seat]) {
      throw new Error('Draft schedule must match each seat’s quota');
    }
    if ([pools[seat], forced[seat], blocked[seat]].some((ids) => new Set(ids).size !== ids.length)
      || forced[seat].length > rules.quotas[seat]
      || [...forced[seat], ...blocked[seat]].some((id) => !pools[seat].includes(id))
      || forced[seat].some((id) => blocked[seat].includes(id))) {
      throw new Error('Invalid draft roster or encounter restrictions');
    }
  }
  if (forced.player.some((id) => forced.opponent.includes(id))) throw new Error('A forced pick cannot be reserved for both seats');
  const draft = { pools, rules, forced, blocked, picked: forced, activeSeat: nextPicker(rules, forced) };
  if (!canFinish(draft)) throw new Error('Encounter rules leave no legal draft completion');
  return draft;
}

export function getDraftOptions(draft: DisciplineDraft, seat: MatchSeat): string[] {
  if (seat !== draft.activeSeat) return [];
  return available(draft, seat).filter((id) => canFinish({ ...draft, picked: { ...draft.picked, [seat]: [...draft.picked[seat], id] } }));
}

export function pickDiscipline(draft: DisciplineDraft, seat: MatchSeat, id: string): DisciplineDraft {
  if (!getDraftOptions(draft, seat).includes(id)) return draft;
  const picked = { ...draft.picked, [seat]: [...draft.picked[seat], id] };
  return { ...draft, picked, activeSeat: nextPicker(draft.rules, picked) };
}
