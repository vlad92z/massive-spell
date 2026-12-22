import fireboltSymbol from '../assets/combat/rune-symbols/fire_firebolt.svg';
import scorchSymbol from '../assets/combat/rune-symbols/fire_scorch.svg';
import pyroblastSymbol from '../assets/combat/rune-symbols/fire_pyroblast.svg';
import burnSymbol from '../assets/combat/rune-symbols/fire_burn.svg';
import enflameSymbol from '../assets/combat/rune-symbols/fire_enflame.svg';
import iceBlockSymbol from '../assets/combat/rune-symbols/frost_ice_block.svg';
import frostNovaSymbol from '../assets/combat/rune-symbols/frost_frost_nova.svg';
import iceGorgeSymbol from '../assets/combat/rune-symbols/frost_ice_gorge.svg';
import frostArmorSymbol from '../assets/combat/rune-symbols/frost_frost_armor.svg';
import crystallizeSymbol from '../assets/combat/rune-symbols/frost_crystallize.svg';
import gustSymbol from '../assets/combat/rune-symbols/wind_gust.svg';
import windstormSymbol from '../assets/combat/rune-symbols/wind_windstorm.svg';
import equilibriumSymbol from '../assets/combat/rune-symbols/wind_equilibrium.svg';
import tailwindSymbol from '../assets/combat/rune-symbols/wind_tailwind.svg';
import tempestSymbol from '../assets/combat/rune-symbols/wind_tempest.svg';
import shadowboltSymbol from '../assets/combat/rune-symbols/void_shadowbolt.svg';
import supernovaSymbol from '../assets/combat/rune-symbols/void_supernova.svg';
import darkMatterSymbol from '../assets/combat/rune-symbols/void_dark_matter.svg';
import darknessSymbol from '../assets/combat/rune-symbols/void_darkness.svg';
import voidTendrilsSymbol from '../assets/combat/rune-symbols/void_void_tendrils.svg';
import sproutSymbol from '../assets/combat/rune-symbols/life_sprout.svg';
import regrowthSymbol from '../assets/combat/rune-symbols/life_regrowth.svg';
import healingRainSymbol from '../assets/combat/rune-symbols/life_healing_rain.svg';
import restoreSymbol from '../assets/combat/rune-symbols/life_restore.svg';
import wildGrowthSymbol from '../assets/combat/rune-symbols/life_wild_growth.svg';
import lightningBoltSymbol from '../assets/combat/rune-symbols/lightning_lightningbolt.svg';
import sparkSymbol from '../assets/combat/rune-symbols/lightning_spark.svg';
import powerSourceSymbol from '../assets/combat/rune-symbols/lightning_power_source.svg';
import shortCircuitSymbol from '../assets/combat/rune-symbols/lightning_short_circuit.svg';
import thunderStrikeSymbol from '../assets/combat/rune-symbols/lightning_thunder_strike.svg';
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
import type { CharacterRoster, CombatCardDefinition, CombatCatalog, Discipline } from '../types/sharedCombat';
import { balanceFingerprint } from './balanceMetrics';
import { BASE_FOCUS, PLAY_FOCUS_COST } from './sharedCombatQueries';

export const STARTING_HEALTH = 99;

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
    cinder: { id: 'cinder', name: 'Firebolt', disciplineId: 'fire', power: 5, shield: 0 },
    rimeguard: { id: 'rimeguard', name: 'Ice Block', disciplineId: 'frost', power: 2, shield: 5 },
    gust: { id: 'gust', name: 'Gust', disciplineId: 'wind', power: 5, shield: 0 },
    'void-shard': { id: 'void-shard', name: 'Shadowbolt', disciplineId: 'void', power: 5, shield: 0 },
    sprout: { id: 'sprout', name: 'Sprout', disciplineId: 'life', power: 2, shield: 5 },
    spark: { id: 'spark', name: 'Lightning Bolt', disciplineId: 'lightning', power: 5, shield: 0 },
    burn: { id: 'burn', name: 'Burn', disciplineId: 'fire', power: 0, shield: 0, consume: {}, passive: { trigger: 'end-turn', effect: { type: 'self-damage', amount: 'source-stats' } } },
    'ice-block': { id: 'ice-block', name: 'Frost Armor', disciplineId: 'frost', power: 3, shield: 0, passive: { trigger: 'end-turn', effect: { type: 'grant-shield', amount: 1, filter: { adjacent: true } } } },
    tailwind: { id: 'tailwind', name: 'Tailwind', disciplineId: 'wind', power: 1, shield: 3, cast: { type: 'change-focus', amount: 1, target: 'self' }, passive: { trigger: 'overload', effect: { type: 'change-focus', amount: 1, target: 'self' } } },
    darkness: { id: 'darkness', name: 'Darkness', disciplineId: 'void', power: 3, shield: 0, passive: { trigger: 'end-turn', effect: { type: 'destroy-lowest-power' } } },
    restore: { id: 'restore', name: 'Restore', disciplineId: 'life', power: 1, shield: 4, cast: { type: 'heal', amount: 1, per: 'adjacent-rune' } },
    circuit: { id: 'circuit', name: 'Short Circuit', disciplineId: 'lightning', power: 3, shield: 0, passive: { trigger: 'overload', effect: { type: 'destroy', selection: 'all', filter: { adjacent: true } } } },
    pyre: { id: 'pyre', name: 'Pyroblast', disciplineId: 'fire', power: 1, shield: 0, cast: { type: 'power-per-adjacent-self-damage' } },
    'frost-blast': { id: 'frost-blast', name: 'Ice Gorge', disciplineId: 'frost', power: 3, shield: 0, passive: { trigger: 'shielded-play', effect: { type: 'gain-power', amount: 1 } } },
    whirlwind: { id: 'whirlwind', name: 'Equilibrium', disciplineId: 'wind', power: 3, shield: 3, cast: { type: 'change-focus', amount: 2, target: 'both' } },
    'void-blast': { id: 'void-blast', name: 'Dark Matter', disciplineId: 'void', power: 5, shield: 0, cast: { type: 'discard-random', amount: 1, target: 'self' } },
    'healing-rain': { id: 'healing-rain', name: 'Healing Rain', disciplineId: 'life', power: 3, shield: 4, passive: { trigger: 'end-turn', effect: { type: 'heal', amount: 4, target: 'both' } } },
    charge: { id: 'charge', name: 'Power Source', disciplineId: 'lightning', power: 2, shield: 0, passive: { trigger: 'end-turn', effect: { type: 'gain-power', amount: 1 } } },
    scorch: { id: 'scorch', name: 'Scorch', disciplineId: 'fire', power: 4, shield: 0, passive: { trigger: 'end-turn', effect: { type: 'scorch-fire' } } },
    'frost-nova': { id: 'frost-nova', name: 'Frost Nova', disciplineId: 'frost', power: 3, shield: 0, cast: { type: 'grant-shield', amount: 1, per: 'shielded-rune' } },
    windstorm: { id: 'windstorm', name: 'Windstorm', disciplineId: 'wind', power: 2, shield: 2, passive: { trigger: 'overload', effect: { type: 'return-highest-enemy' } } },
    supernova: { id: 'supernova', name: 'Supernova', disciplineId: 'void', power: 2, shield: 0, passive: { trigger: 'discard', effect: { type: 'gain-power', amount: 3 } } },
    regrowth: { id: 'regrowth', name: 'Regrowth', disciplineId: 'life', power: 2, shield: 3, passive: { trigger: 'friendly-play', effect: { type: 'heal', amount: 2 } } },
    shock: { id: 'shock', name: 'Spark', disciplineId: 'lightning', power: 4, shield: 0, passive: { trigger: 'overload', effect: { type: 'change-focus', amount: 2, target: 'self' } } },
    'fire-shatter': { ...shatter, id: 'fire-shatter', name: 'Enflame', disciplineId: 'fire', power: 1, cast: { type: 'destroy', selection: 'manual', count: 1, selfDamageTargetPower: true, selfDamageTargetShield: true } },
    'frost-shatter': { id: 'frost-shatter', name: 'Crystallize', disciplineId: 'frost', power: 4, shield: 0, consume: { owner: 'friendly' }, cast: { type: 'grant-shield', amount: 'consumed-power' } },
    'wind-shatter': { id: 'wind-shatter', name: 'Tempest', disciplineId: 'wind', power: 2, shield: 0, cast: { type: 'return', filter: {}, selection: 'manual' } },
    'void-shatter': { ...shatter, id: 'void-shatter', name: 'Void Tendrils', disciplineId: 'void', passive: { trigger: 'start-turn', effect: { type: 'discard-random', amount: 1, target: 'self' } } },
    'life-shatter': { id: 'life-shatter', name: 'Wild Growth', disciplineId: 'life', power: 2, shield: 0, consume: { owner: 'friendly' }, cast: { type: 'heal', amount: 'source-stats' } },
    'lightning-shatter': { ...shatter, id: 'lightning-shatter', name: 'Thunder Strike', disciplineId: 'lightning', passive: { trigger: 'overload', effect: { type: 'change-focus', amount: 2, target: 'opponent' } } },
  },
} satisfies CombatCatalog;

export const SHARED_COMBAT_CATALOG = STARTER_COMBAT_CATALOG;

type CardId = keyof typeof SHARED_COMBAT_CATALOG.cards;

// Keep definition IDs stable so existing rosters and card artwork work with either ruleset.
const lineControlChanges: Partial<Record<CardId, Partial<CombatCardDefinition>>> = {
  rimeguard: { power: 5 },
  sprout: { power: 5 },
  burn: { passive: undefined },
  'ice-block': { power: 5, passive: undefined },
  tailwind: {
    cast: { type: 'draw-runes', amount: 1, target: 'self' },
    passive: { trigger: 'overload', effect: { type: 'draw-runes', amount: 1, target: 'self' } },
  },
  restore: { power: 5, cast: undefined },
  pyre: { cast: { type: 'gain-power', amount: 1, per: 'adjacent-rune' } },
  'frost-blast': { power: 5, passive: undefined },
  whirlwind: { cast: { type: 'draw-runes', amount: 2, target: 'both' } },
  'healing-rain': { power: 5, passive: undefined },
  scorch: { passive: { trigger: 'end-turn', effect: { type: 'grant-power', amount: 1, filter: { adjacent: true } } } },
  'frost-nova': { power: 5, cast: undefined },
  regrowth: { power: 5, passive: undefined },
  shock: { passive: { trigger: 'overload', effect: { type: 'draw-runes', amount: 2, target: 'self' } } },
  'fire-shatter': { cast: { type: 'destroy', selection: 'manual', count: 1 } },
  'frost-shatter': { cast: undefined },
  'life-shatter': { cast: undefined },
  'lightning-shatter': { passive: { trigger: 'overload', effect: { type: 'draw-runes', amount: 2, target: 'opponent' } } },
};

export const LINE_CONTROL_CATALOG: CombatCatalog = {
  disciplines: STARTER_DISCIPLINES,
  cards: Object.fromEntries(Object.entries(SHARED_COMBAT_CATALOG.cards).map(([id, card]) => [
    id, { ...card, shield: 0, ...lineControlChanges[id as CardId] },
  ])),
};

export const STARTER_CARD_MEDIA = {
  cinder: { cardImageSrc: fireboltArt, symbolImageSrc: fireboltSymbol, spellSound: fireSound },
  scorch: { cardImageSrc: scorchArt, symbolImageSrc: scorchSymbol, spellSound: fireSound },
  pyre: { cardImageSrc: pyroblastArt, symbolImageSrc: pyroblastSymbol, spellSound: fireSound },
  burn: { cardImageSrc: burnArt, symbolImageSrc: burnSymbol, spellSound: fireSound },
  'fire-shatter': { cardImageSrc: enflameArt, symbolImageSrc: enflameSymbol, spellSound: fireSound },
  rimeguard: { cardImageSrc: iceBlockArt, symbolImageSrc: iceBlockSymbol, spellSound: frostSound },
  'frost-nova': { cardImageSrc: frostNovaArt, symbolImageSrc: frostNovaSymbol, spellSound: lifeSound },
  'frost-blast': { cardImageSrc: iceGorgeArt, symbolImageSrc: iceGorgeSymbol, spellSound: frostSound },
  'ice-block': { cardImageSrc: frostArmorArt, symbolImageSrc: frostArmorSymbol, spellSound: frostSound },
  'frost-shatter': { cardImageSrc: crystallizeArt, symbolImageSrc: crystallizeSymbol, spellSound: lifeSound },
  gust: { cardImageSrc: gustArt, symbolImageSrc: gustSymbol, spellSound: windSound },
  windstorm: { cardImageSrc: windstormArt, symbolImageSrc: windstormSymbol, spellSound: windSound },
  whirlwind: { cardImageSrc: equilibriumArt, symbolImageSrc: equilibriumSymbol, spellSound: windSound },
  tailwind: { cardImageSrc: tailwindArt, symbolImageSrc: tailwindSymbol, spellSound: windSound },
  'wind-shatter': { cardImageSrc: tempestArt, symbolImageSrc: tempestSymbol, spellSound: windSound },
  'void-shard': { cardImageSrc: shadowboltArt, symbolImageSrc: shadowboltSymbol, spellSound: voidSound },
  supernova: { cardImageSrc: supernovaArt, symbolImageSrc: supernovaSymbol, spellSound: voidBlastSound },
  'void-blast': { cardImageSrc: darkMatterArt, symbolImageSrc: darkMatterSymbol, spellSound: voidSound },
  darkness: { cardImageSrc: darknessArt, symbolImageSrc: darknessSymbol, spellSound: voidBlastSound },
  'void-shatter': { cardImageSrc: voidTendrilsArt, symbolImageSrc: voidTendrilsSymbol, spellSound: voidBlastSound },
  sprout: { cardImageSrc: sproutArt, symbolImageSrc: sproutSymbol, spellSound: lifeSound },
  regrowth: { cardImageSrc: regrowthArt, symbolImageSrc: regrowthSymbol, spellSound: lifeSound },
  'healing-rain': { cardImageSrc: healingRainArt, symbolImageSrc: healingRainSymbol, spellSound: lifeSound },
  restore: { cardImageSrc: restoreArt, symbolImageSrc: restoreSymbol, spellSound: lifeSound },
  'life-shatter': { cardImageSrc: wildGrowthArt, symbolImageSrc: wildGrowthSymbol, spellSound: lifeSound },
  spark: { cardImageSrc: lightningBoltArt, symbolImageSrc: lightningBoltSymbol, spellSound: lightningSound },
  shock: { cardImageSrc: sparkArt, symbolImageSrc: sparkSymbol, spellSound: lightningSound },
  charge: { cardImageSrc: powerSourceArt, symbolImageSrc: powerSourceSymbol, spellSound: lightningSound },
  circuit: { cardImageSrc: shortCircuitArt, symbolImageSrc: shortCircuitSymbol, spellSound: lightningSound },
  'lightning-shatter': { cardImageSrc: thunderStrikeArt, symbolImageSrc: thunderStrikeSymbol, spellSound: lightningSound },
} satisfies Record<CardId, { cardImageSrc: string; symbolImageSrc: string; spellSound: string }>;

export const ADVENTURE_REWARD_CARD_IDS: readonly CardId[] = [];

const starterRosterCards: Readonly<Record<string, readonly CardId[]>> = {
  fire: ['cinder', 'scorch', 'pyre', 'burn', 'fire-shatter'],
  frost: ['rimeguard', 'frost-nova', 'frost-blast', 'ice-block', 'frost-shatter'],
  wind: ['gust', 'windstorm', 'whirlwind', 'tailwind', 'wind-shatter'],
  void: ['void-shard', 'supernova', 'void-blast', 'darkness', 'void-shatter'],
  life: ['sprout', 'regrowth', 'healing-rain', 'restore', 'life-shatter'],
  lightning: ['spark', 'shock', 'charge', 'circuit', 'lightning-shatter'],
};

export const BALANCE_CATALOG_VERSION = balanceFingerprint([SHARED_COMBAT_CATALOG, starterRosterCards, BASE_FOCUS, PLAY_FOCUS_COST]);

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
