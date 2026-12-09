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
  name: 'Shatter', power: 1, shield: 0,
  cast: { type: 'destroy', selection: 'manual', count: 1 },
} as const;

export const STARTER_COMBAT_CATALOG = {
  disciplines: STARTER_DISCIPLINES,
  cards: {
    cinder: { id: 'cinder', name: 'Cinder', disciplineId: 'fire', power: 4, shield: 0 },
    rimeguard: { id: 'rimeguard', name: 'Rimeguard', disciplineId: 'frost', power: 3, shield: 6 },
    gust: { id: 'gust', name: 'Gust', disciplineId: 'wind', power: 4, shield: 0 },
    'void-shard': { id: 'void-shard', name: 'Void Shard', disciplineId: 'void', power: 4, shield: 0 },
    sprout: { id: 'sprout', name: 'Sprout', disciplineId: 'life', power: 3, shield: 6 },
    spark: { id: 'spark', name: 'Spark', disciplineId: 'lightning', power: 4, shield: 0 },
    burn: { id: 'burn', name: 'Burn', disciplineId: 'fire', power: 0, shield: 0, consume: {}, passive: { trigger: 'start-turn', effect: { type: 'self-damage', amount: 'source-power' } } },
    'ice-block': { id: 'ice-block', name: 'Ice Block', disciplineId: 'frost', power: 2, shield: 0, passive: { trigger: 'end-turn', effect: { type: 'grant-shield', amount: 3 } } },
    tailwind: { id: 'tailwind', name: 'Tailwind', disciplineId: 'wind', power: 2, shield: 0, cast: { type: 'change-focus', amount: 1, target: 'self' } },
    darkness: { id: 'darkness', name: 'Darkness', disciplineId: 'void', power: 3, shield: 0, passive: { trigger: 'end-turn', effect: { type: 'destroy-lowest-power' } } },
    restore: { id: 'restore', name: 'Restore', disciplineId: 'life', power: 1, shield: 0, cast: { type: 'heal', amount: 1, per: 'allied-rune' } },
    circuit: { id: 'circuit', name: 'Circuit', disciplineId: 'lightning', power: 1, shield: 0, passive: { trigger: 'overload', effect: { type: 'destroy', selection: 'all', filter: { adjacent: true } } } },
    pyre: { id: 'pyre', name: 'Pyre', disciplineId: 'fire', power: 0, shield: 0, cast: { type: 'power-per-ally-self-damage' } },
    'frost-blast': { id: 'frost-blast', name: 'Frost Blast', disciplineId: 'frost', power: 1, shield: 0, passive: { trigger: 'shield-gained', effect: { type: 'gain-power', amount: 1 } } },
    whirlwind: { id: 'whirlwind', name: 'Whirlwind', disciplineId: 'wind', power: 3, shield: 0, cast: { type: 'change-focus', amount: 2, target: 'both' } },
    'void-blast': { id: 'void-blast', name: 'Void Blast', disciplineId: 'void', power: 6, shield: 0, cast: { type: 'discard-random', amount: 1, target: 'self' } },
    'healing-rain': { id: 'healing-rain', name: 'Healing Rain', disciplineId: 'life', power: 3, shield: 0, passive: { trigger: 'end-turn', effect: { type: 'heal', amount: 2, target: 'both' } } },
    charge: { id: 'charge', name: 'Charge', disciplineId: 'lightning', power: 2, shield: 0, passive: { trigger: 'end-turn', effect: { type: 'gain-power', amount: 1 } } },
    scorch: { id: 'scorch', name: 'Scorch', disciplineId: 'fire', power: 0, shield: 0, passive: { trigger: 'end-turn', effect: { type: 'scorch-fire' } } },
    'frost-nova': { id: 'frost-nova', name: 'Frost Nova', disciplineId: 'frost', power: 2, shield: 0, passive: { trigger: 'start-turn', effect: { type: 'shield-to-power' } } },
    windstorm: { id: 'windstorm', name: 'Windstorm', disciplineId: 'wind', power: 2, shield: 0, passive: { trigger: 'overload', effect: { type: 'return-highest-enemy' } } },
    supernova: { id: 'supernova', name: 'Supernova', disciplineId: 'void', power: 2, shield: 0, passive: { trigger: 'discard', effect: { type: 'gain-power', amount: 1 } } },
    regrowth: { id: 'regrowth', name: 'Regrowth', disciplineId: 'life', power: 2, shield: 0, passive: { trigger: 'life-destroyed', effect: { type: 'heal', amount: 2 } } },
    shock: { id: 'shock', name: 'Shock', disciplineId: 'lightning', power: 2, shield: 0, passive: { trigger: 'overload', effect: { type: 'change-focus', amount: 1, target: 'self' } } },
    'fire-shatter': { id: 'fire-shatter', name: 'Shatter', disciplineId: 'fire', power: 3, shield: 0, consume: { owner: 'friendly' } },
    'frost-shatter': { id: 'frost-shatter', name: 'Chill', disciplineId: 'frost', power: 1, shield: 0, consume: { owner: 'friendly' }, cast: { type: 'grant-shield', amount: 'consumed-power' } },
    'wind-shatter': { id: 'wind-shatter', name: 'Breeze', disciplineId: 'wind', power: 2, shield: 0, cast: { type: 'return', filter: {}, selection: 'manual' } },
    'void-shatter': { ...shatter, id: 'void-shatter', name: 'Void Tendrils', disciplineId: 'void', passive: { trigger: 'start-turn', effect: { type: 'discard-random', amount: 1, target: 'both' } } },
    'life-shatter': { id: 'life-shatter', name: 'Wild Growth', disciplineId: 'life', power: 2, shield: 0, consume: { owner: 'friendly' }, cast: { type: 'heal', amount: 'source-power' } },
    'lightning-shatter': { ...shatter, id: 'lightning-shatter', name: 'Lightning Bolt', disciplineId: 'lightning' },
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
  pyre: CARD_DEFINITIONS.Firebolt,
  'frost-blast': CARD_DEFINITIONS.FrostShield,
  whirlwind: CARD_DEFINITIONS.Tornado,
  'void-blast': CARD_DEFINITIONS.ShadowBolt,
  'healing-rain': CARD_DEFINITIONS.Heal,
  charge: CARD_DEFINITIONS.LightningBolt,
  scorch: CARD_DEFINITIONS.Scorch,
  'frost-nova': CARD_DEFINITIONS.Avalanche,
  windstorm: CARD_DEFINITIONS.Tornado,
  supernova: CARD_DEFINITIONS.VoidTendrils,
  regrowth: CARD_DEFINITIONS.Heal,
  shock: CARD_DEFINITIONS.LightningBolt,
  'fire-shatter': CARD_DEFINITIONS.Scorch,
  'frost-shatter': CARD_DEFINITIONS.Avalanche,
  'wind-shatter': CARD_DEFINITIONS.Tornado,
  'void-shatter': CARD_DEFINITIONS.VoidTendrils,
  'life-shatter': CARD_DEFINITIONS.Heal,
  'lightning-shatter': CARD_DEFINITIONS.LightningBolt,
} satisfies Record<CardId, (typeof CARD_DEFINITIONS)[keyof typeof CARD_DEFINITIONS]>;

export const ADVENTURE_REWARD_CARD_IDS: readonly CardId[] = [];

const starterRosterCards: Readonly<Record<string, readonly CardId[]>> = {
  fire: ['cinder', 'scorch', 'pyre', 'burn', 'fire-shatter'],
  frost: ['rimeguard', 'frost-nova', 'frost-blast', 'ice-block', 'frost-shatter'],
  wind: ['gust', 'windstorm', 'whirlwind', 'tailwind', 'wind-shatter'],
  void: ['void-shard', 'supernova', 'void-blast', 'darkness', 'void-shatter'],
  life: ['sprout', 'regrowth', 'healing-rain', 'restore', 'life-shatter'],
  lightning: ['spark', 'shock', 'charge', 'circuit', 'lightning-shatter'],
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
