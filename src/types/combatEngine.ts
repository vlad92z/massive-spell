import type { MatchCommand, MatchEntry, MatchRules, MatchSeat, SharedMatch } from './sharedCombat';

type OpponentPolicy = { type: 'turn-search' } | { type: 'encounter'; tactics: number };

export type CombatRequest = { randomState: number } & (
  | { type: 'start-match'; entries: Readonly<Record<MatchSeat, MatchEntry>>; rules?: Partial<MatchRules> }
  | { type: 'command'; match: SharedMatch; command: MatchCommand }
  | { type: 'opponent-step'; match: SharedMatch; policy: OpponentPolicy }
);

export type CombatUpdate = { match: SharedMatch; randomState: number } | null;
export type GameTransition<State> = State | Promise<State>;

// Resolve one action. A snapshot carries the new player hand and appended public log.
// Null means the action was rejected and the previous state can still be used.
export type CombatEngine = (request: CombatRequest, signal?: AbortSignal) => GameTransition<CombatUpdate>;
