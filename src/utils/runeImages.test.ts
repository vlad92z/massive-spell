import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from './cardCatalog';
import { createRuneFromCardName } from './runeEffects';

describe('cardCatalog artwork', () => {
  it('defines card and token artwork on every card entry', () => {
    Object.values(CARD_DEFINITIONS).forEach((card) => {
      expect(card.cardImageSrc).toContain('card_');
      expect(card.tokenImageSrc).toContain('token_');
    });
  });

  it('defines a spell animation and sound on every card', () => {
    Object.values(CARD_DEFINITIONS).forEach((card) => {
      expect(card.spellAnimation.frames.length).toBeGreaterThan(0);
      expect(card.spellAnimation.frameDurationMs).toBeGreaterThan(0);
      expect(card.spellSound).toContain('.mp3');
    });
  });

  it('gives Barricade its stone sound and forward-and-back stone animation', () => {
    const { spellSound, spellAnimation: { frames } } = CARD_DEFINITIONS.Barricade;
    expect(spellSound).toContain('spell_stone.mp3');
    expect(frames.map((frame) => frame.split('/').at(-1))).toEqual(
      [1, 2, 3, 4, 5, 5, 5, 4, 3, 2, 1].map((frame) => `orb_stone_${frame}.png`),
    );
  });

  it('gives Void Tendrils its dedicated void blast sound', () => {
    expect(CARD_DEFINITIONS.VoidTendrils.spellSound).toContain('void_blast.mp3');
  });

  it('uses card-specific artwork for Barricade and Headwind', () => {
    expect(createRuneFromCardName({ id: 'life-common', cardName: 'Barricade' }).cardImageSrc).toContain('card_barricade.png');
    expect(createRuneFromCardName({ id: 'wind-uncommon', cardName: 'Headwind' }).cardImageSrc).toContain('card_headwind.png');
  });

  it('stores both resolved image values on created cards', () => {
    const rune = createRuneFromCardName({ id: 'frost-common', cardName: 'FrostShield' });

    expect(rune).toMatchObject({
      cardImageSrc: CARD_DEFINITIONS.FrostShield.cardImageSrc,
      tokenImageSrc: CARD_DEFINITIONS.FrostShield.tokenImageSrc,
      spellAnimation: CARD_DEFINITIONS.FrostShield.spellAnimation,
      spellSound: CARD_DEFINITIONS.FrostShield.spellSound,
    });
  });
});
