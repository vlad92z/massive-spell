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
  it('advances to the next encounter without an upgrade offer', () => {
    const first = firstEncounter();
    const firstMatch = startMatch(first);
    expect(first.map.activeEncounter?.monsterId).toBe('goblin');
    expect(Object.values(first.map.tiles).flatMap(({ events }) => Object.values(events)).every((event) => event?.kind === 'combat')).toBe(true);
    expect(firstMatch.sides.opponent.health).toBe(18);
    const afterWin = won(first, firstMatch);
    expect(afterWin.phase).toBe('map');
    expect(afterWin.offers).toEqual([]);
    expect(afterWin.roster).toBe(first.roster);
    expect(afterWin.map.tiles['1,0'].events.A?.cleared).toBe(true);

    const second = travelInSharedAdventure(afterWin, { kind: 'location', tileKey: '1,0', locationId: 'B' });
    expect(second.map.activeEncounter?.monsterId).toBe('witch');
    const secondMatch = startMatch(second);
    expect(secondMatch.sides.player.health).toBe(75);
    expect(secondMatch.sides.opponent.health).toBe(24);
    expect(secondMatch.cards['player:fire-1'].definitionId).toBe('cinder');
  });

  it('only offers a rune with an explicit eligible loot override when the default pool is empty', () => {
    const { roster } = createSharedAdventure();
    const draft = ['fire', 'wind', 'void'];
    expect(createAdventureRewardOffers(roster, draft, undefined, () => 0)).toEqual([]);
    expect(createAdventureRewardOffers(roster, draft, ['sprout', 'sprout'], () => 0)).toEqual(['sprout']);
    const noLife = { ...roster, disciplines: roster.disciplines.filter(({ disciplineId }) => disciplineId !== 'life') };
    expect(createAdventureRewardOffers(noLife, draft, ['sprout'], () => 0)).toEqual([]);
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
