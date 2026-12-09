import fireboltArt from '../assets/combat/rune-backgrounds/fire/firebolt.jpg';
import scorchArt from '../assets/combat/rune-backgrounds/fire/scorch.jpg';
import pyroblastArt from '../assets/combat/rune-backgrounds/fire/pyroblast.jpg';
import burnArt from '../assets/combat/rune-backgrounds/fire/burn.jpg';
import enflameArt from '../assets/combat/rune-backgrounds/fire/enflame.jpg';
import iceBlockArt from '../assets/combat/rune-backgrounds/frost/ice-block.jpg';
import frostNovaArt from '../assets/combat/rune-backgrounds/frost/frost-nova.jpg';
import iceGorgeArt from '../assets/combat/rune-backgrounds/frost/ice-gorge.jpg';
import frostArmorArt from '../assets/combat/rune-backgrounds/frost/frost-armor.jpg';
import crystallizeArt from '../assets/combat/rune-backgrounds/frost/crystallize.jpg';
import gustArt from '../assets/combat/rune-backgrounds/wind/gust.jpg';
import windstormArt from '../assets/combat/rune-backgrounds/wind/windstorm.jpg';
import equilibriumArt from '../assets/combat/rune-backgrounds/wind/equilibrium.jpg';
import tailwindArt from '../assets/combat/rune-backgrounds/wind/tailwind.jpg';
import tempestArt from '../assets/combat/rune-backgrounds/wind/tempest.jpg';
import shadowboltArt from '../assets/combat/rune-backgrounds/void/shadowbolt.jpg';
import supernovaArt from '../assets/combat/rune-backgrounds/void/supernova.jpg';
import darkMatterArt from '../assets/combat/rune-backgrounds/void/dark-matter.jpg';
import darknessArt from '../assets/combat/rune-backgrounds/void/darkness.jpg';
import voidTendrilsArt from '../assets/combat/rune-backgrounds/void/void-tendrils.jpg';
import sproutArt from '../assets/combat/rune-backgrounds/life/sprout.jpg';
import regrowthArt from '../assets/combat/rune-backgrounds/life/regrowth.jpg';
import healingRainArt from '../assets/combat/rune-backgrounds/life/healing-rain.jpg';
import restoreArt from '../assets/combat/rune-backgrounds/life/restore.jpg';
import wildGrowthArt from '../assets/combat/rune-backgrounds/life/wild-growth.jpg';
import lightningBoltArt from '../assets/combat/rune-backgrounds/lightning/lightning-bolt.jpg';
import sparkArt from '../assets/combat/rune-backgrounds/lightning/spark.jpg';
import powerSourceArt from '../assets/combat/rune-backgrounds/lightning/power-source.jpg';
import shortCircuitArt from '../assets/combat/rune-backgrounds/lightning/short-circuit.jpg';
import thunderStrikeArt from '../assets/combat/rune-backgrounds/lightning/thunder-strike.jpg';
import fireSound from '../assets/sounds/rune_fire.mp3';
import frostSound from '../assets/sounds/rune_frost.mp3';
import windSound from '../assets/sounds/rune_wind.mp3';
import voidSound from '../assets/sounds/rune_void.mp3';
import voidBlastSound from '../assets/sounds/void_blast.mp3';
import lifeSound from '../assets/sounds/rune_life.mp3';
import lightningSound from '../assets/sounds/rune_lightning.mp3';
import type { CharacterRoster, CombatCatalog, Discipline } from '../types/sharedCombat';
import { balanceFingerprint } from './balanceMetrics';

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
    cinder: { id: 'cinder', name: 'Firebolt', disciplineId: 'fire', power: 4, shield: 0 },
    rimeguard: { id: 'rimeguard', name: 'Ice Block', disciplineId: 'frost', power: 3, shield: 6 },
    gust: { id: 'gust', name: 'Gust', disciplineId: 'wind', power: 4, shield: 0 },
    'void-shard': { id: 'void-shard', name: 'Shadowbolt', disciplineId: 'void', power: 4, shield: 0 },
    sprout: { id: 'sprout', name: 'Sprout', disciplineId: 'life', power: 3, shield: 6 },
    spark: { id: 'spark', name: 'Lightning Bolt', disciplineId: 'lightning', power: 4, shield: 0 },
    burn: { id: 'burn', name: 'Burn', disciplineId: 'fire', power: 0, shield: 0, consume: {}, passive: { trigger: 'end-turn', effect: { type: 'self-damage', amount: 'source-power' } } },
    'ice-block': { id: 'ice-block', name: 'Frost Armor', disciplineId: 'frost', power: 2, shield: 0, passive: { trigger: 'end-turn', effect: { type: 'grant-shield', amount: 3 } } },
    tailwind: { id: 'tailwind', name: 'Tailwind', disciplineId: 'wind', power: 2, shield: 0, cast: { type: 'change-focus', amount: 1, target: 'self' } },
    darkness: { id: 'darkness', name: 'Darkness', disciplineId: 'void', power: 3, shield: 0, passive: { trigger: 'end-turn', effect: { type: 'destroy-lowest-power' } } },
    restore: { id: 'restore', name: 'Restore', disciplineId: 'life', power: 1, shield: 0, cast: { type: 'heal', amount: 1, per: 'allied-rune' } },
    circuit: { id: 'circuit', name: 'Short Circuit', disciplineId: 'lightning', power: 1, shield: 0, passive: { trigger: 'overload', effect: { type: 'destroy', selection: 'all', filter: { adjacent: true } } } },
    pyre: { id: 'pyre', name: 'Pyroblast', disciplineId: 'fire', power: 0, shield: 0, cast: { type: 'power-per-ally-self-damage' } },
    'frost-blast': { id: 'frost-blast', name: 'Ice Gorge', disciplineId: 'frost', power: 3, shield: 0, passive: { trigger: 'shield-gained', effect: { type: 'gain-power', amount: 1 } } },
    whirlwind: { id: 'whirlwind', name: 'Equilibrium', disciplineId: 'wind', power: 3, shield: 0, cast: { type: 'change-focus', amount: 2, target: 'both' } },
    'void-blast': { id: 'void-blast', name: 'Dark Matter', disciplineId: 'void', power: 6, shield: 0, cast: { type: 'discard-random', amount: 1, target: 'self' } },
    'healing-rain': { id: 'healing-rain', name: 'Healing Rain', disciplineId: 'life', power: 3, shield: 0, passive: { trigger: 'end-turn', effect: { type: 'heal', amount: 2, target: 'both' } } },
    charge: { id: 'charge', name: 'Power Source', disciplineId: 'lightning', power: 2, shield: 0, passive: { trigger: 'end-turn', effect: { type: 'gain-power', amount: 1 } } },
    scorch: { id: 'scorch', name: 'Scorch', disciplineId: 'fire', power: 1, shield: 0, passive: { trigger: 'end-turn', effect: { type: 'scorch-fire' } } },
    'frost-nova': { id: 'frost-nova', name: 'Frost Nova', disciplineId: 'frost', power: 2, shield: 0, cast: { type: 'shield-to-power' } },
    windstorm: { id: 'windstorm', name: 'Windstorm', disciplineId: 'wind', power: 3, shield: 0, passive: { trigger: 'overload', effect: { type: 'return-highest-enemy' } } },
    supernova: { id: 'supernova', name: 'Supernova', disciplineId: 'void', power: 2, shield: 0, passive: { trigger: 'discard', effect: { type: 'gain-power', amount: 1 } } },
    regrowth: { id: 'regrowth', name: 'Regrowth', disciplineId: 'life', power: 2, shield: 0, passive: { trigger: 'friendly-play', effect: { type: 'heal', amount: 2 } } },
    shock: { id: 'shock', name: 'Spark', disciplineId: 'lightning', power: 2, shield: 0, passive: { trigger: 'overload', effect: { type: 'change-focus', amount: 1, target: 'self' } } },
    'fire-shatter': { id: 'fire-shatter', name: 'Enflame', disciplineId: 'fire', power: 3, shield: 0, consume: { owner: 'friendly' } },
    'frost-shatter': { id: 'frost-shatter', name: 'Crystallize', disciplineId: 'frost', power: 1, shield: 0, consume: { owner: 'friendly' }, cast: { type: 'grant-shield', amount: 'consumed-power' } },
    'wind-shatter': { id: 'wind-shatter', name: 'Tempest', disciplineId: 'wind', power: 2, shield: 0, cast: { type: 'return', filter: {}, selection: 'manual' } },
    'void-shatter': { ...shatter, id: 'void-shatter', name: 'Void Tendrils', disciplineId: 'void', passive: { trigger: 'start-turn', effect: { type: 'discard-random', amount: 1, target: 'both' } } },
    'life-shatter': { id: 'life-shatter', name: 'Wild Growth', disciplineId: 'life', power: 2, shield: 0, consume: { owner: 'friendly' }, cast: { type: 'heal', amount: 'source-power' } },
    'lightning-shatter': { ...shatter, id: 'lightning-shatter', name: 'Thunder Strike', disciplineId: 'lightning' },
  },
} satisfies CombatCatalog;

export const SHARED_COMBAT_CATALOG = STARTER_COMBAT_CATALOG;

type CardId = keyof typeof SHARED_COMBAT_CATALOG.cards;

export const STARTER_CARD_MEDIA = {
  cinder: { cardImageSrc: fireboltArt, spellSound: fireSound },
  scorch: { cardImageSrc: scorchArt, spellSound: fireSound },
  pyre: { cardImageSrc: pyroblastArt, spellSound: fireSound },
  burn: { cardImageSrc: burnArt, spellSound: fireSound },
  'fire-shatter': { cardImageSrc: enflameArt, spellSound: fireSound },
  rimeguard: { cardImageSrc: iceBlockArt, spellSound: frostSound },
  'frost-nova': { cardImageSrc: frostNovaArt, spellSound: lifeSound },
  'frost-blast': { cardImageSrc: iceGorgeArt, spellSound: frostSound },
  'ice-block': { cardImageSrc: frostArmorArt, spellSound: frostSound },
  'frost-shatter': { cardImageSrc: crystallizeArt, spellSound: lifeSound },
  gust: { cardImageSrc: gustArt, spellSound: windSound },
  windstorm: { cardImageSrc: windstormArt, spellSound: windSound },
  whirlwind: { cardImageSrc: equilibriumArt, spellSound: windSound },
  tailwind: { cardImageSrc: tailwindArt, spellSound: windSound },
  'wind-shatter': { cardImageSrc: tempestArt, spellSound: windSound },
  'void-shard': { cardImageSrc: shadowboltArt, spellSound: voidSound },
  supernova: { cardImageSrc: supernovaArt, spellSound: voidBlastSound },
  'void-blast': { cardImageSrc: darkMatterArt, spellSound: voidSound },
  darkness: { cardImageSrc: darknessArt, spellSound: voidBlastSound },
  'void-shatter': { cardImageSrc: voidTendrilsArt, spellSound: voidBlastSound },
  sprout: { cardImageSrc: sproutArt, spellSound: lifeSound },
  regrowth: { cardImageSrc: regrowthArt, spellSound: lifeSound },
  'healing-rain': { cardImageSrc: healingRainArt, spellSound: lifeSound },
  restore: { cardImageSrc: restoreArt, spellSound: lifeSound },
  'life-shatter': { cardImageSrc: wildGrowthArt, spellSound: lifeSound },
  spark: { cardImageSrc: lightningBoltArt, spellSound: lightningSound },
  shock: { cardImageSrc: sparkArt, spellSound: lightningSound },
  charge: { cardImageSrc: powerSourceArt, spellSound: lightningSound },
  circuit: { cardImageSrc: shortCircuitArt, spellSound: lightningSound },
  'lightning-shatter': { cardImageSrc: thunderStrikeArt, spellSound: lightningSound },
} satisfies Record<CardId, { cardImageSrc: string; spellSound: string }>;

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
