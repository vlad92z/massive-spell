import type { CSSProperties } from 'react';
import sampleRune from '../../../assets/combat/rune-symbols/sample_rune.svg';
import type { MatchSeat } from '../../../types/sharedCombat';
import { STARTER_CARD_MEDIA } from '../../../utils/sharedCombatCatalog';
import './CombatRuneArtwork.css';

const cardMedia: Readonly<Record<string, { cardImageSrc: string }>> = STARTER_CARD_MEDIA;
const symbolMask = { '--rune-symbol-mask': `url("${sampleRune}")` } as CSSProperties;

export function CombatRuneArtwork({ cardId, owner = 'player', label, glow = false }: {
  cardId: string;
  owner?: MatchSeat;
  label?: string;
  glow?: boolean;
}) {
  return (
    <span className="combat-rune-artwork" data-owner={owner}
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label || undefined} style={symbolMask}>
      <img className="combat-rune-artwork__background" src={cardMedia[cardId].cardImageSrc} alt="" />
      <span className="combat-rune-artwork__symbol" />
      {glow && <span className="combat-rune-artwork__glow" />}
    </span>
  );
}
