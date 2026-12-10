/**
 * Unit tests for tooltip card builders.
 */

import { describe, expect, it } from 'vitest';
import { createRuneFromCardName } from './runeEffects';
import { buildRuneTooltipCards } from './tooltipCards';

describe('tooltipCards', () => {
  it('uses shared effect-only rune descriptions in tooltip cards', () => {
    const firebolt = createRuneFromCardName({ id: 'fire', cardName: 'Firebolt' });
    const tendrils = createRuneFromCardName({ id: 'void', cardName: 'VoidTendrils' });

    const cards = buildRuneTooltipCards([firebolt, tendrils], tendrils.id);

    expect(cards[0]).toMatchObject({
      runeType: 'Void',
      runeTypes: ['Void'],
      title: tendrils.name,
      runeRarity: tendrils.rarity,
      imageSrc: tendrils.cardImageSrc,
    });
    expect(cards[1]?.title).toBe(firebolt.name);
    expect(cards[0]?.description).not.toContain('Requires');
    expect(cards[1]?.description).not.toContain('Requires');
  });

  it('preserves every rune type for multi-type card presentation', () => {
    const rune = createRuneFromCardName({ id: 'fire-wind', cardName: 'Firebolt' });
    rune.runeTypes = ['Fire', 'Wind'];

    expect(buildRuneTooltipCards([rune])[0]?.runeTypes).toEqual(['Fire', 'Wind']);
  });
});
