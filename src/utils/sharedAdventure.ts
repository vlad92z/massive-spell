import type { MapTravelTarget, MonsterId, SoloMapState } from '../types/game';
import type { CharacterRoster, SharedMatch } from '../types/sharedCombat';
import { createAdventureRewardOffers, swapAdventureReward } from './deckDrafting';
import { MONSTER_CATALOG, type MonsterDefinition } from './monsterCatalog';
import { getRegionDefinition } from './regionCatalog';
import { createStarterRoster, STARTING_HEALTH } from './sharedCombatCatalog';
import { completeActiveMapEncounter, discoverSoloMapRoad, initializeSoloMap, travelOnSoloMap } from './soloMap';

export interface SharedAdventure {
  map: SoloMapState;
  roster: CharacterRoster;
  wins: number;
  phase: 'map' | 'encounter' | 'reward' | 'victory' | 'defeat';
  offers: readonly string[];
}

const encounterOrder: readonly MonsterId[] = ['goblin', 'witch', 'shade'];

function updateEncounterTier(map: SoloMapState, wins: number): SoloMapState {
  const monsterId = encounterOrder[Math.min(wins, encounterOrder.length - 1)];
  const tiles = Object.fromEntries(Object.entries(map.tiles).map(([key, tile]) => [key, {
    ...tile,
    events: Object.fromEntries(Object.entries(tile.events).map(([location, event]) => [location,
      event?.kind === 'combat' && !event.cleared ? { ...event, monsterId, tokenId: null } : event,
    ])),
  }]));
  return { ...map, tiles };
}

export function createSharedAdventure(): SharedAdventure {
  const map = initializeSoloMap();
  return {
    map: { ...map, availableEventTokenIds: getRegionDefinition(map.regionId).eventTokens.filter(({ kind }) => kind === 'combat').map(({ id }) => id) },
    roster: createStarterRoster('Arcane Apprentice', STARTING_HEALTH),
    wins: 0, phase: 'map', offers: [],
  };
}

export function revealAdventureRoad(run: SharedAdventure, target: Extract<MapTravelTarget, { kind: 'road' }>, random = Math.random) {
  if (run.phase !== 'map') return null;
  const discovery = discoverSoloMapRoad(run.map, target, random, run.wins >= encounterOrder.length ? 1 : null);
  if (!discovery) return null;
  return { run: { ...run, map: updateEncounterTier(discovery.map, run.wins) }, arrivalTarget: discovery.arrivalTarget };
}

export function travelInSharedAdventure(run: SharedAdventure, target: MapTravelTarget, random = Math.random): SharedAdventure {
  if (run.phase !== 'map') return run;
  if (target.kind === 'road') {
    const discovery = revealAdventureRoad(run, target, random);
    return discovery ? travelInSharedAdventure(discovery.run, discovery.arrivalTarget, random) : run;
  }
  const arrival = travelOnSoloMap(run.map, target, random);
  return { ...run, map: arrival.map, phase: arrival.enteredEncounter ? 'encounter' : 'map' };
}

export function finishAdventureEncounter(run: SharedAdventure, encounterId: string, match: SharedMatch, random = Math.random): SharedAdventure {
  const encounter = run.map.activeEncounter;
  if (run.phase !== 'encounter' || encounter?.id !== encounterId || !match.result) return run;
  if (match.result.winner !== 'player') return { ...run, phase: 'defeat' };

  const monster: MonsterDefinition = MONSTER_CATALOG[encounter.monsterId];
  const wins = run.wins + 1;
  const map = updateEncounterTier(completeActiveMapEncounter(run.map), wins);
  if (monster.isBoss) return { ...run, map, wins, phase: 'victory' };
  const offers = createAdventureRewardOffers(run.roster, match.sides.player.draftedDisciplines, monster.sharedCombat.lootCardIds, random);
  return { ...run, map, wins, offers, phase: offers.length ? 'reward' : 'map' };
}

export function finishAdventureReward(run: SharedAdventure, choice?: { offerId: string; replacementId: string }): SharedAdventure {
  if (run.phase !== 'reward') return run;
  const roster = choice ? swapAdventureReward(run.roster, run.offers, choice.offerId, choice.replacementId) : run.roster;
  if (choice && roster === run.roster) return run;
  return { ...run, roster, offers: [], phase: 'map' };
}
