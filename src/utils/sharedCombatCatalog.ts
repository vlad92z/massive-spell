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
  'fire-shatter': CARD_DEFINITIONS.Scorch,
  'frost-shatter': CARD_DEFINITIONS.Avalanche,
  'wind-shatter': CARD_DEFINITIONS.Tornado,
  'void-shatter': CARD_DEFINITIONS.VoidTendrils,
  'life-shatter': CARD_DEFINITIONS.ThrowRock,
  'lightning-shatter': CARD_DEFINITIONS.LightningBolt,
} satisfies Record<CardId, (typeof CARD_DEFINITIONS)[keyof typeof CARD_DEFINITIONS]>;

export const ADVENTURE_REWARD_CARD_IDS: readonly CardId[] = [];

const starterRosterCards: Readonly<Record<string, readonly CardId[]>> = {
  fire: ['cinder', 'cinder', 'cinder', 'cinder', 'fire-shatter'],
  frost: ['rimeguard', 'rimeguard', 'rimeguard', 'rimeguard', 'frost-shatter'],
  wind: ['gust', 'gust', 'gust', 'gust', 'wind-shatter'],
  void: ['void-shard', 'void-shard', 'void-shard', 'void-shard', 'void-shatter'],
  life: ['sprout', 'sprout', 'sprout', 'sprout', 'life-shatter'],
  lightning: ['spark', 'spark', 'spark', 'spark', 'lightning-shatter'],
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
