import { describe, expect, it } from 'vitest';
import { createCombatPreviewDraft, createDraftedCombatPreviewStore, pickCombatPreviewDiscipline } from '../state/stores/combatPreviewStore';
import type { SharedMatch } from '../types/sharedCombat';
import { createAdventureRewardOffers } from './deckDrafting';
import { getDraftOptions } from './disciplineDraft';
import {
  createSharedAdventure, finishAdventureEncounter, finishAdventureReward, revealAdventureRoad, travelInSharedAdventure,
  type SharedAdventure,
} from './sharedAdventure';

function startMatch(run: SharedAdventure, preferred = 'fire') {
  const { monsterId } = run.map.activeEncounter!;
  let session = createCombatPreviewDraft(monsterId, undefined, run.roster);
  while (session.draft.activeSeat) {
    const options = getDraftOptions(session.draft, 'player');
    session = pickCombatPreviewDiscipline(session, options.includes(preferred) ? preferred : options[0]);
  }
  return createDraftedCombatPreviewStore(session).getState().match;
}

function won(run: SharedAdventure, match: SharedMatch) {
  return finishAdventureEncounter(run, run.map.activeEncounter!.id, { ...match, result: { reason: 'health', winner: 'player' } }, () => 0);
}

function firstEncounter() {
  return travelInSharedAdventure(createSharedAdventure(), { kind: 'road', tileKey: '0,0', roadId: 'right-75' }, () => 0);
}

describe('shared-board Greenwood Adventure', () => {
  it('swaps an offered reward into its own Discipline and deals it only when that Discipline is drafted', () => {
    const first = firstEncounter();
    const firstMatch = startMatch(first);
    expect(first.map.activeEncounter?.monsterId).toBe('goblin');
    expect(Object.values(first.map.tiles).flatMap(({ events }) => Object.values(events)).every((event) => event?.kind === 'combat')).toBe(true);
    expect(firstMatch.sides.opponent.health).toBe(18);
    const reward = won(first, firstMatch);
    expect(reward.phase).toBe('reward');
    expect(reward.offers).toHaveLength(3);
    expect(reward.offers).toContain('wildfire');
    expect(reward.map.tiles['1,0'].events.A?.cleared).toBe(true);
    expect(finishAdventureReward(reward, { offerId: 'wildfire', replacementId: 'wind-1' })).toBe(reward);
    expect(finishAdventureReward(reward, { offerId: 'void-rend', replacementId: 'fire-1' })).toBe(reward);
    expect(finishAdventureReward(reward).roster).toBe(first.roster);

    const swapped = finishAdventureReward(reward, { offerId: 'wildfire', replacementId: 'fire-1' });
    expect(swapped.roster.disciplines.every(({ cards }) => cards.length === 5)).toBe(true);
    expect(finishAdventureReward(swapped, { offerId: 'wildfire', replacementId: 'fire-2' })).toBe(swapped);
    const second = travelInSharedAdventure(swapped, { kind: 'location', tileKey: '1,0', locationId: 'B' });
    expect(second.map.activeEncounter?.monsterId).toBe('witch');
    const secondMatch = startMatch(second);
    expect(secondMatch.sides.player.health).toBe(75);
    expect(secondMatch.sides.opponent.health).toBe(24);
    expect(secondMatch.cards['player:fire-1'].definitionId).toBe('wildfire');
    const frostDraft = createCombatPreviewDraft('witch', undefined, second.roster);
    let other = pickCombatPreviewDiscipline(frostDraft, 'frost');
    other = pickCombatPreviewDiscipline(other, 'void');
    other = pickCombatPreviewDiscipline(other, 'life');
    const skippedFire = createDraftedCombatPreviewStore(other).getState().match;
    expect(skippedFire.sides.player.draftedDisciplines).not.toContain('fire');
    expect(Object.values(skippedFire.cards).some(({ definitionId }) => definitionId === 'wildfire')).toBe(false);
  });

  it('offers Life-only loot without a Life pick and falls back when the roster lacks Life', () => {
    const run = createSharedAdventure();
    const lifeLoot = ['sprout', 'regrowth', 'heartwood-ward'];
    const draft = ['fire', 'wind', 'void'];
    expect(createAdventureRewardOffers(run.roster, draft, lifeLoot, () => 0).sort()).toEqual([...lifeLoot].sort());
    const roster = { ...run.roster, disciplines: run.roster.disciplines.filter(({ disciplineId }) => disciplineId !== 'life') };
    expect(createAdventureRewardOffers(roster, draft, lifeLoot, () => 0)).toEqual(['wildfire', 'squall', 'void-rend']);
  });

  it('reveals the final boss after three wins and bypasses rewards on its defeat', () => {
    const first = firstEncounter();
    const second = travelInSharedAdventure(finishAdventureReward(won(first, startMatch(first))), { kind: 'location', tileKey: '1,0', locationId: 'B' });
    const third = travelInSharedAdventure(finishAdventureReward(won(second, startMatch(second))), { kind: 'location', tileKey: '1,0', locationId: 'C' });
    expect(third.map.activeEncounter?.monsterId).toBe('shade');
    expect(startMatch(third).sides.opponent.health).toBe(34);
    const beforeBoss = finishAdventureReward(won(third, startMatch(third)));
    expect(beforeBoss.wins).toBe(3);
    const discovery = revealAdventureRoad(beforeBoss, { kind: 'road', tileKey: '1,0', roadId: 'bottom-75' }, () => 0)!;
    const tile = discovery.run.map.tiles[discovery.arrivalTarget.tileKey];
    const boss = Object.values(tile.events).find((event) => event?.kind === 'boss');
    expect(boss?.monsterId).toBe('golem-lord');
    const arrived = travelInSharedAdventure(discovery.run, discovery.arrivalTarget);
    const ready = finishAdventureReward(won(arrived, startMatch(arrived)));
    const encountered = travelInSharedAdventure(ready, { kind: 'location', tileKey: tile.key, locationId: boss!.locationId });
    expect(encountered.map.activeEncounter?.monsterId).toBe('golem-lord');
    const finished = won(encountered, startMatch(encountered));
    expect(finished.phase).toBe('victory');
    expect(finished.offers).toEqual([]);
    expect(finished.map.tiles[tile.key].events[boss!.locationId]?.cleared).toBe(true);
  });
});
