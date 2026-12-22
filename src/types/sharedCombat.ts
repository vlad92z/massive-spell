export type MatchSeat = 'player' | 'opponent';

export interface Discipline {
  id: string;
  name: string;
}

export interface CombatCardDefinition {
  id: string;
  name: string;
  disciplineId: string;
  power: number;
  shield: number;
  consume?: CardTargetFilter;
  cast?: CastEffect;
  passive?: { trigger: Exclude<PassiveTrigger, 'discard' | 'shielded-play' | 'life-destroyed' | 'friendly-play'>; effect: AutomaticEffect }
    | { trigger: 'discard' | 'shielded-play'; effect: PowerEffect }
    | { trigger: 'life-destroyed' | 'friendly-play'; effect: { type: 'heal'; amount: number } };
}

export interface CardTargetFilter {
  owner?: 'friendly' | 'enemy';
  disciplineId?: string;
  minPower?: { value: number; inclusive: boolean };
  maxPower?: { value: number; inclusive: boolean };
}

type DestroySelection = { selection: 'all' } | { selection: 'manual' | 'random'; count: number };

export type DestroyEffect = {
  type: 'destroy';
  filter?: CardTargetFilter & { adjacent?: boolean };
  powerPerDestroyed?: number;
  selfDamageTargetPower?: boolean;
  selfDamageTargetShield?: boolean;
} & DestroySelection;

export type PassiveTrigger = 'start-turn' | 'end-turn' | 'overload' | 'discard' | 'shielded-play' | 'life-destroyed' | 'friendly-play';
type PowerEffect = { type: 'gain-power'; amount: number; per?: 'allied-rune' | 'shielded-rune' | 'adjacent-rune' };
type GrantPowerEffect = { type: 'grant-power'; amount: number; filter: CardTargetFilter & { adjacent?: boolean } };
type ShieldEffect = { type: 'grant-shield'; amount: number; filter?: CardTargetFilter & { adjacent?: boolean }; per?: 'shielded-rune' };
type FocusEffect = { type: 'change-focus'; amount: number; target: 'self' | 'opponent' | 'both' };
type CardZoneEffect = { type: 'discard-random' | 'draw-runes'; amount: number; target: 'self' | 'opponent' | 'both' };
type HealthEffect = { type: 'heal'; amount: number; per?: 'allied-rune' | 'adjacent-rune'; target?: 'both' } | { type: 'self-damage'; amount: number | 'source-power' | 'source-stats' };
type VariableCast = { type: 'self-damage' | 'grant-shield'; amount: 'consumed-power' } | { type: 'heal'; amount: 'source-power' } | { type: 'heal'; amount: 'source-stats' };
type SelfDestroyEffect = { type: 'destroy-self' };
type ManualReturnEffect = { type: 'return'; filter: CardTargetFilter & { adjacent?: boolean }; selection?: 'manual' };
type RandomReturnEffect = { type: 'return'; filter: CardTargetFilter & { adjacent?: boolean }; selection: 'random' };
export type ReturnEffect = ManualReturnEffect | RandomReturnEffect;
type ImmediateEffect = PowerEffect | GrantPowerEffect | ShieldEffect | CardZoneEffect | HealthEffect | FocusEffect | SelfDestroyEffect
  | { type: 'destroy-lowest-power' } | { type: 'return-self' } | { type: 'power-per-ally-self-damage' }
  | { type: 'power-per-adjacent-self-damage' } | { type: 'scorch-fire' } | { type: 'return-highest-enemy' };
export type AutomaticEffect = (DestroyEffect & { selection: 'all' | 'random' }) | RandomReturnEffect | ImmediateEffect;
export type CombatEffect = DestroyEffect | ReturnEffect | ImmediateEffect;
export type CastEffect = CombatEffect | VariableCast;

export interface CombatCatalog {
  disciplines: readonly Discipline[];
  cards: Readonly<Record<string, CombatCardDefinition>>;
}

export interface RosterCard {
  id: string;
  definitionId: string;
}

export interface CharacterRoster {
  name: string;
  maxHealth: number;
  disciplines: readonly { disciplineId: string; cards: readonly RosterCard[] }[];
}

export interface MatchEntry {
  roster: CharacterRoster;
  draftedDisciplines: readonly string[];
}

export interface MatchRules {
  objective?: 'line-control';
  rows: number;
  columns: number;
  firstSeat: MatchSeat;
  firstTurnFocus?: number;
  openingHandSize: number;
  handLimit: number;
  skipOpeningAttack: boolean;
  roundLimit: number;
  timeoutOutcome: 'defeat' | 'draw';
  simultaneousDefeatOutcome: 'defeat' | 'draw';
}

export interface MatchCard {
  id: string;
  definitionId: string;
  owner: MatchSeat;
}

export interface MatchSide {
  name: string;
  health: number;
  maxHealth: number;
  focus: number;
  draftedDisciplines: readonly string[];
  drawPile: readonly string[];
  hand: readonly string[];
  discardPile: readonly string[];
}

export interface PlacedCard {
  cardId: string;
  power: number;
  shield: number;
}

export interface BoardPosition {
  row: number;
  column: number;
}

export interface SharedMatch {
  rules: Readonly<MatchRules>;
  activeSeat: MatchSeat;
  completedTurns: number;
  result: MatchResult | null;
  sides: Readonly<Record<MatchSeat, MatchSide>>;
  cards: Readonly<Record<string, MatchCard>>;
  board: readonly (readonly (PlacedCard | null)[])[];
  combatLog: readonly CombatLogEntry[];
  pendingTarget: PendingTarget | null;
  lineControl?: { previousPassWasQuiet: boolean; boardChangedAtStart: boolean };
  balanceStart?: { seed: number; catalogVersion: string };
}

export interface EffectSource {
  seat: MatchSeat;
  sourceId: string;
  origin: BoardPosition;
}

interface PendingSelection extends EffectSource {
  parentEventId: string;
}

export interface PendingDestroy extends PendingSelection {
  kind: 'destroy';
  effect: DestroyEffect;
  remaining: number;
  destroyed: number;
}

export type PendingTarget = PendingDestroy | (PendingSelection & { kind: 'return'; effect: ManualReturnEffect });

export type MatchResult =
  | { reason: 'health'; winner: MatchSeat | null }
  | { reason: 'timeout' | 'stalemate'; winner: MatchSeat | null }
  | { reason: 'line-control'; winner: MatchSeat };

export interface PlaceCardCommand {
  seat: MatchSeat;
  cardId: string;
  position: BoardPosition;
}

export type MatchCommand =
  | ({ type: 'place-card' } & PlaceCardCommand)
  | { type: 'draw-card'; seat: MatchSeat }
  | { type: 'select-target'; seat: MatchSeat; position: BoardPosition }
  | { type: 'end-turn'; seat: MatchSeat };

export type RemovalReason = 'shield-break' | 'consume' | 'destroy';

export interface RemovedCard extends PlacedCard {
  owner: MatchSeat;
  position: BoardPosition;
  reason: RemovalReason;
}

export type CombatLogEvent = (
  | { type: 'card-played'; cardId: string; position: BoardPosition }
  | { type: 'turn-passed' }
  | { type: 'attack-skipped' }
  | { type: 'attack-committed'; defender: MatchSeat; power: number; contributors?: readonly Pick<PlacedCard, 'cardId' | 'power'>[] }
  | { type: 'shield-blocked'; defender: MatchSeat; amount: number }
  | { type: 'shield-absorbed'; defender: MatchSeat; amount: number; shieldLeft: number }
  | { type: 'shield-absorbed'; cardId: string; position: BoardPosition; amount: number; shieldLeft: number }
  | ({ type: 'card-removed'; sourceId?: string; shield?: number } & Omit<RemovedCard, 'shield'>)
  | { type: 'effect-triggered'; cardId: string; position: BoardPosition; trigger: 'cast' | PassiveTrigger | 'shield-gained' }
  | { type: 'power-changed'; cardId: string; amount: number; power: number }
  | { type: 'focus-changed'; seat: MatchSeat; amount: number; focus: number }
  | { type: 'shield-granted'; seat: MatchSeat; amount: number; shield: number }
  | { type: 'shield-lost'; seat: MatchSeat; amount: number; shield: number }
  | { type: 'shield-granted'; cardId: string; position: BoardPosition; amount: number; shield: number }
  | { type: 'no-destroy-targets'; cardId: string }
  | { type: 'no-effect-targets'; cardId: string; effect: 'grant-shield' | 'return' }
  | { type: 'cards-drawn'; seat: MatchSeat; amount: number; overflow: number }
  | { type: 'cards-discarded'; seat: MatchSeat; amount: number }
  | { type: 'card-returned'; cardId: string; owner: MatchSeat; position: BoardPosition; destination: 'hand' | 'discard' }
  | { type: 'health-healed'; seat: MatchSeat; amount: number; healthLeft: number }
  | { type: 'self-damage-committed'; seat: MatchSeat; amount: number }
  | { type: 'health-damaged'; defender: MatchSeat; amount: number; healthLeft: number }
  | { type: 'match-ended'; result: MatchResult }
) & { parentEventId?: string };

export interface CombatLogEntry {
  turn: number;
  seat: MatchSeat;
  action: MatchCommand['type'] | 'start-turn';
  events: readonly (CombatLogEvent & { id: string })[];
}
