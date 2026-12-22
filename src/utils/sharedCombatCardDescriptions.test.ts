import { describe, expect, it } from 'vitest';
import { describeSharedCombatCard, describeSharedCombatEffects } from './sharedCombatCardDescriptions';
import { SHARED_COMBAT_CATALOG } from './sharedCombatCatalog';

describe('describeSharedCombatEffects', () => {
  it('derives Supernova’s discard description from its configured effect', () => {
    const supernova = SHARED_COMBAT_CATALOG.cards.supernova;
    expect(describeSharedCombatEffects(supernova).passive).toEqual({ trigger: 'Discard', text: 'Gain 3 Power' });
    expect(describeSharedCombatEffects({
      ...supernova,
      passive: { trigger: 'discard', effect: { type: 'gain-power', amount: 4 } },
    }).passive).toEqual({ trigger: 'Discard', text: 'Gain 4 Power' });
  });

  it('describes every catalogue card using its shared combat effects', () => {
    const descriptions = Object.fromEntries(Object.entries(SHARED_COMBAT_CATALOG.cards)
      .map(([id, card]) => [id, describeSharedCombatCard(card).split('\n').slice(1)]));
    expect(descriptions).toEqual({
      cinder: [], rimeguard: [], gust: [], 'void-shard': [], sprout: [], spark: [],
      burn: ['Consume a rune', "End: Lose Health equal to this rune's Power + Shield"],
      'ice-block': ['End: Give all adjacent runes 1 Shield'],
      tailwind: ['Gain 1 Focus', 'Overload: Gain 1 Focus'],
      darkness: ['End: Destroy the rune with the lowest Power'],
      restore: ['Restore 1 Health for every adjacent rune'],
      circuit: ['Overload: Destroy all adjacent runes'],
      pyre: ['Gain 1 Power for every adjacent rune. Lose that much Health'],
      'frost-blast': ['When a rune with Shield is played: Gain 1 Power'],
      whirlwind: ['Everybody gains 2 Focus'],
      'void-blast': ['Discard 1 rune at random'],
      'healing-rain': ['End: Everybody restores 4 Health'],
      charge: ['End: Gain 1 Power'],
      scorch: ['End: Adjacent runes gain 1 Power. Lose 1 Health for each adjacent rune'],
      'frost-nova': ['Gain 1 Shield for every rune with Shield'],
      windstorm: ['Overload: Return the enemy rune with the highest Power'],
      supernova: ['Discard: Gain 3 Power'],
      regrowth: ['When you play a rune: Restore 2 Health'],
      shock: ['Overload: Gain 2 Focus'],
      'fire-shatter': ['Destroy a rune. Lose Health equal to its Power + Shield'],
      'frost-shatter': ['Consume a friendly rune', "Gain Shield equal to the consumed rune's Power"],
      'wind-shatter': ['Return a rune'],
      'void-shatter': ['Destroy a rune', 'Start: Discard 1 rune at random'],
      'life-shatter': ['Consume a friendly rune', "Restore Health equal to this rune's Power + Shield"],
      'lightning-shatter': ['Destroy a rune', 'Overload: Opponent gains 2 Focus'],
    });
  });

  it('uses configured values for shield, health, focus, and discard effects', () => {
    const base = SHARED_COMBAT_CATALOG.cards.cinder;
    const cases = [
      { cast: { type: 'grant-shield', amount: 4, filter: { adjacent: true } }, expected: 'Give all adjacent runes 4 Shield' },
      { cast: { type: 'grant-shield', amount: 4, per: 'shielded-rune' }, expected: 'Gain 4 Shield for every rune with Shield' },
      { cast: { type: 'heal', amount: 4, per: 'adjacent-rune' }, expected: 'Restore 4 Health for every adjacent rune' },
      { cast: { type: 'change-focus', amount: 4, target: 'both' }, expected: 'Everybody gains 4 Focus' },
      { cast: { type: 'discard-random', amount: 4, target: 'self' }, expected: 'Discard 4 runes at random' },
    ] as const;
    for (const { cast, expected } of cases) {
      expect(describeSharedCombatCard({ ...base, cast }).split('\n')[1]).toBe(expected);
    }
  });
});
