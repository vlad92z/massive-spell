import iceboundArt from '../assets/runes/cards/icebound.jpg';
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

export const STARTER_COMBAT_CATALOG = {
  disciplines: STARTER_DISCIPLINES,
  cards: {
    cinder: { id: 'cinder', name: 'Cinder', disciplineId: 'fire', power: 3, shield: 0 },
    furnace: { id: 'furnace', name: 'Furnace', disciplineId: 'fire', power: 3, shield: 0,
      consume: { owner: 'friendly', disciplineId: 'fire' }, cast: { type: 'self-damage', amount: 2 } },
    scorch: { id: 'scorch', name: 'Scorch', disciplineId: 'fire', power: 2, shield: 0, cast: {
      type: 'destroy', selection: 'manual', count: 1, filter: { owner: 'enemy', maxPower: { value: 2, inclusive: true } },
    } },
    rimeguard: { id: 'rimeguard', name: 'Rimeguard', disciplineId: 'frost', power: 1, shield: 2 },
    icebound: { id: 'icebound', name: 'Icebound', disciplineId: 'frost', power: 2, shield: 2,
      consume: { owner: 'friendly', disciplineId: 'frost' } },
    thaw: { id: 'thaw', name: 'Thaw', disciplineId: 'frost', power: 1, shield: 0, cast: {
      type: 'return', filter: { owner: 'enemy', adjacent: true, maxPower: { value: 2, inclusive: true } },
    } },
    gust: { id: 'gust', name: 'Gust', disciplineId: 'wind', power: 1, shield: 0, cast: { type: 'change-focus', amount: 1, target: 'self' } },
    tailwind: { id: 'tailwind', name: 'Tailwind', disciplineId: 'wind', power: 2, shield: 0,
      consume: { owner: 'friendly', disciplineId: 'wind' }, cast: { type: 'change-focus', amount: 1, target: 'both' } },
    crosswind: { id: 'crosswind', name: 'Crosswind', disciplineId: 'wind', power: 2, shield: 0, cast: {
      type: 'return', filter: { owner: 'enemy', adjacent: true },
    } },
    'void-shard': { id: 'void-shard', name: 'Void Shard', disciplineId: 'void', power: 2, shield: 0 },
    'hollow-grasp': { id: 'hollow-grasp', name: 'Hollow Grasp', disciplineId: 'void', power: 1, shield: 0,
      consume: { owner: 'enemy', maxPower: { value: 2, inclusive: true } }, cast: { type: 'discard-random', amount: 1, target: 'opponent' } },
    unmake: { id: 'unmake', name: 'Unmake', disciplineId: 'void', power: 1, shield: 0, cast: {
      type: 'destroy', selection: 'manual', count: 1, filter: { owner: 'enemy' },
    } },
    sprout: { id: 'sprout', name: 'Sprout', disciplineId: 'life', power: 2, shield: 0 },
    regrowth: { id: 'regrowth', name: 'Regrowth', disciplineId: 'life', power: 1, shield: 0,
      consume: { owner: 'enemy', maxPower: { value: 1, inclusive: true } }, passive: { trigger: 'start-turn', effect: { type: 'heal', amount: 2 } } },
    'bark-ward': { id: 'bark-ward', name: 'Bark Ward', disciplineId: 'life', power: 2, shield: 1, passive: {
      trigger: 'end-turn', effect: { type: 'grant-shield', amount: 1, target: 'lowest-shield-friendly', adjacent: true },
    } },
    spark: { id: 'spark', name: 'Spark', disciplineId: 'lightning', power: 2, shield: 0, passive: {
      trigger: 'overload', effect: { type: 'destroy', selection: 'random', count: 1,
        filter: { adjacent: true, owner: 'enemy', maxPower: { value: 2, inclusive: true } } },
    } },
    arcflash: { id: 'arcflash', name: 'Arcflash', disciplineId: 'lightning', power: 3, shield: 0,
      consume: { owner: 'friendly', disciplineId: 'lightning' } },
    thunderclap: { id: 'thunderclap', name: 'Thunderclap', disciplineId: 'lightning', power: 1, shield: 0, cast: {
      type: 'destroy', selection: 'all', filter: { adjacent: true }, powerPerDestroyed: 1,
    } },

  },
} satisfies CombatCatalog;

const adventureRewardCards = {
  wildfire: { id: 'wildfire', name: 'Wildfire', disciplineId: 'fire', power: 4, shield: 0 },
  'glacial-ward': { id: 'glacial-ward', name: 'Glacial Ward', disciplineId: 'frost', power: 2, shield: 3 },
  squall: { id: 'squall', name: 'Squall', disciplineId: 'wind', power: 2, shield: 0, cast: { type: 'change-focus', amount: 1, target: 'self' } },
  'void-rend': { id: 'void-rend', name: 'Void Rend', disciplineId: 'void', power: 2, shield: 0, cast: {
    type: 'destroy', selection: 'manual', count: 1, filter: { owner: 'enemy' },
  } },
  'heartwood-ward': { id: 'heartwood-ward', name: 'Heartwood Ward', disciplineId: 'life', power: 3, shield: 2 },
  'storm-spark': { id: 'storm-spark', name: 'Storm Spark', disciplineId: 'lightning', power: 3, shield: 0, passive: {
    trigger: 'overload', effect: { type: 'destroy', selection: 'random', count: 1,
      filter: { adjacent: true, owner: 'enemy', maxPower: { value: 2, inclusive: true } } },
  } },
} satisfies CombatCatalog['cards'];

export const SHARED_COMBAT_CATALOG = {
  ...STARTER_COMBAT_CATALOG,
  cards: { ...STARTER_COMBAT_CATALOG.cards, ...adventureRewardCards },
} satisfies CombatCatalog;

export const STARTER_CARD_MEDIA = {
  cinder: CARD_DEFINITIONS.Firebolt, furnace: CARD_DEFINITIONS.Firebolt, scorch: CARD_DEFINITIONS.Scorch,
  rimeguard: CARD_DEFINITIONS.FrostShield,
  icebound: { ...CARD_DEFINITIONS.FrostShield, cardImageSrc: iceboundArt },
  thaw: CARD_DEFINITIONS.AmplifyMagic,
  gust: CARD_DEFINITIONS.Headwind, tailwind: CARD_DEFINITIONS.Headwind, crosswind: CARD_DEFINITIONS.Tornado,
  'void-shard': CARD_DEFINITIONS.ShadowBolt, 'hollow-grasp': CARD_DEFINITIONS.VoidTendrils, unmake: CARD_DEFINITIONS.ShadowBolt,
  sprout: CARD_DEFINITIONS.Heal, regrowth: CARD_DEFINITIONS.Heal, 'bark-ward': CARD_DEFINITIONS.Barricade,
  spark: CARD_DEFINITIONS.LightningBolt, arcflash: CARD_DEFINITIONS.LightningBolt, thunderclap: CARD_DEFINITIONS.LightningBolt,
  wildfire: CARD_DEFINITIONS.Scorch, 'glacial-ward': CARD_DEFINITIONS.FrostShield, squall: CARD_DEFINITIONS.Tornado,
  'void-rend': CARD_DEFINITIONS.VoidTendrils, 'heartwood-ward': CARD_DEFINITIONS.Barricade, 'storm-spark': CARD_DEFINITIONS.LightningBolt,
} satisfies Record<keyof typeof SHARED_COMBAT_CATALOG.cards, (typeof CARD_DEFINITIONS)[keyof typeof CARD_DEFINITIONS]>;

export const ADVENTURE_REWARD_CARD_IDS = Object.keys(adventureRewardCards);

const starterRosterCards: Record<string, readonly (keyof typeof STARTER_COMBAT_CATALOG.cards)[]> = {
  fire: ['cinder', 'cinder', 'cinder', 'furnace', 'scorch'],
  frost: ['rimeguard', 'rimeguard', 'rimeguard', 'icebound', 'thaw'],
  wind: ['gust', 'gust', 'gust', 'tailwind', 'crosswind'],
  void: ['void-shard', 'void-shard', 'void-shard', 'hollow-grasp', 'unmake'],
  life: ['sprout', 'sprout', 'sprout', 'regrowth', 'bark-ward'],
  lightning: ['spark', 'spark', 'spark', 'arcflash', 'thunderclap'],
};

export const BALANCE_CATALOG_VERSION = balanceFingerprint([SHARED_COMBAT_CATALOG, starterRosterCards]);

export function createStarterRoster(
  name: string, maxHealth: number, overrides: Readonly<Record<string, readonly (keyof typeof SHARED_COMBAT_CATALOG.cards)[]>> = {},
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
