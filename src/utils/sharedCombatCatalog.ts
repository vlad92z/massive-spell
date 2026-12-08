import type { CharacterRoster, CombatCatalog, Discipline } from '../types/sharedCombat';
import { balanceFingerprint } from './balanceMetrics';
import { CARD_DEFINITIONS } from './cardCatalog';

export const STARTER_DISCIPLINES: readonly Discipline[] = [
  { id: 'fire', name: 'Fire' },
  { id: 'frost', name: 'Frost' },
  { id: 'wind', name: 'Wind' },
  { id: 'void', name: 'Void' },
  { id: 'life', name: 'Life' },
  { id: 'lightning', name: 'Lightning' },
];

const shatter = {
  name: 'Shatter', power: 0, shield: 0,
  cast: { type: 'destroy', selection: 'manual', count: 1 },
} as const;

export const STARTER_COMBAT_CATALOG = {
  disciplines: STARTER_DISCIPLINES,
  cards: {
    cinder: { id: 'cinder', name: 'Cinder', disciplineId: 'fire', power: 4, shield: 0 },
    rimeguard: { id: 'rimeguard', name: 'Rimeguard', disciplineId: 'frost', power: 3, shield: 8 },
    gust: { id: 'gust', name: 'Gust', disciplineId: 'wind', power: 4, shield: 0 },
    'void-shard': { id: 'void-shard', name: 'Void Shard', disciplineId: 'void', power: 4, shield: 0 },
    sprout: { id: 'sprout', name: 'Sprout', disciplineId: 'life', power: 3, shield: 8 },
    spark: { id: 'spark', name: 'Spark', disciplineId: 'lightning', power: 4, shield: 0 },
    burn: { id: 'burn', name: 'Burn', disciplineId: 'fire', power: 0, shield: 0, consume: {}, passive: { trigger: 'end-turn', effect: { type: 'self-damage', amount: 'source-power' } } },
    'ice-block': { id: 'ice-block', name: 'Ice Block', disciplineId: 'frost', power: 2, shield: 0, passive: { trigger: 'end-turn', effect: { type: 'grant-shield', amount: 4 } } },
    tailwind: { id: 'tailwind', name: 'Tailwind', disciplineId: 'wind', power: 2, shield: 0, cast: { type: 'change-focus', amount: 1, target: 'self' } },
    darkness: { id: 'darkness', name: 'Darkness', disciplineId: 'void', power: 4, shield: 0, passive: { trigger: 'end-turn', effect: { type: 'destroy-lowest-power' } } },
    restore: { id: 'restore', name: 'Restore', disciplineId: 'life', power: 1, shield: 0, cast: { type: 'heal', amount: 1, per: 'allied-rune' } },
    circuit: { id: 'circuit', name: 'Circuit', disciplineId: 'lightning', power: 3, shield: 0, passive: { trigger: 'overload', effect: { type: 'return-self' } } },
    'fire-shatter': { ...shatter, id: 'fire-shatter', disciplineId: 'fire' },
    'frost-shatter': { ...shatter, id: 'frost-shatter', disciplineId: 'frost' },
    'wind-shatter': { ...shatter, id: 'wind-shatter', disciplineId: 'wind' },
    'void-shatter': { ...shatter, id: 'void-shatter', disciplineId: 'void' },
    'life-shatter': { ...shatter, id: 'life-shatter', disciplineId: 'life' },
    'lightning-shatter': { ...shatter, id: 'lightning-shatter', disciplineId: 'lightning' },
  },
} satisfies CombatCatalog;

export const SHARED_COMBAT_CATALOG = STARTER_COMBAT_CATALOG;

type CardId = keyof typeof SHARED_COMBAT_CATALOG.cards;

export const STARTER_CARD_MEDIA = {
  cinder: CARD_DEFINITIONS.Firebolt,
  rimeguard: CARD_DEFINITIONS.FrostShield,
  gust: CARD_DEFINITIONS.Headwind,
  'void-shard': CARD_DEFINITIONS.ShadowBolt,
  sprout: CARD_DEFINITIONS.Heal,
  spark: CARD_DEFINITIONS.LightningBolt,
  burn: CARD_DEFINITIONS.Scorch,
  'ice-block': CARD_DEFINITIONS.FrostShield,
  tailwind: CARD_DEFINITIONS.Headwind,
  darkness: CARD_DEFINITIONS.VoidTendrils,
  restore: CARD_DEFINITIONS.Heal,
  circuit: CARD_DEFINITIONS.LightningBolt,
  'fire-shatter': CARD_DEFINITIONS.Scorch,
  'frost-shatter': CARD_DEFINITIONS.Avalanche,
  'wind-shatter': CARD_DEFINITIONS.Tornado,
  'void-shatter': CARD_DEFINITIONS.VoidTendrils,
  'life-shatter': CARD_DEFINITIONS.ThrowRock,
  'lightning-shatter': CARD_DEFINITIONS.LightningBolt,
} satisfies Record<CardId, (typeof CARD_DEFINITIONS)[keyof typeof CARD_DEFINITIONS]>;

export const ADVENTURE_REWARD_CARD_IDS: readonly CardId[] = [];

const starterRosterCards: Readonly<Record<string, readonly CardId[]>> = {
  fire: ['cinder', 'cinder', 'cinder', 'burn', 'fire-shatter'],
  frost: ['rimeguard', 'rimeguard', 'rimeguard', 'ice-block', 'frost-shatter'],
  wind: ['gust', 'gust', 'gust', 'tailwind', 'wind-shatter'],
  void: ['void-shard', 'void-shard', 'void-shard', 'darkness', 'void-shatter'],
  life: ['sprout', 'sprout', 'sprout', 'restore', 'life-shatter'],
  lightning: ['spark', 'spark', 'spark', 'circuit', 'lightning-shatter'],
};

export const BALANCE_CATALOG_VERSION = balanceFingerprint([SHARED_COMBAT_CATALOG, starterRosterCards]);

export function createStarterRoster(
  name: string, maxHealth: number, overrides: Readonly<Record<string, readonly CardId[]>> = {},
): CharacterRoster {
  return {
    name,
    maxHealth,
    disciplines: STARTER_DISCIPLINES.map(({ id }) => ({
      disciplineId: id,
      cards: (overrides[id] ?? starterRosterCards[id]).map((definitionId, index) => ({ id: `${id}-${index + 1}`, definitionId })),
    })),
  };
}
