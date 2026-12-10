import type { CSSProperties } from 'react';
import type { MatchSeat } from '../../../types/sharedCombat';
import { STARTER_CARD_MEDIA } from '../../../utils/sharedCombatCatalog';
import type { RunePulse } from './combatBoardMotion';
import './CombatRuneArtwork.css';

const cardMedia: Readonly<Record<string, { cardImageSrc: string; symbolImageSrc: string }>> = STARTER_CARD_MEDIA;

export function CombatRuneArtwork({ cardId, owner = 'player', label, glow = false, pulses }: {
  cardId: string;
  owner?: MatchSeat;
  label?: string;
  glow?: boolean;
  pulses?: readonly RunePulse[];
}) {
  const symbolMask = { '--rune-symbol-mask': `url("${cardMedia[cardId].symbolImageSrc}")` } as CSSProperties;

  return (
    <span className="combat-rune-artwork" data-owner={owner}
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label || undefined} style={symbolMask}>
      <img className="combat-rune-artwork__background" src={cardMedia[cardId].cardImageSrc} alt="" />
      <span className="combat-rune-artwork__symbol" />
      {glow && <span className="combat-rune-artwork__glow" />}
      {pulses?.map(({ id, delay, duration, tone }) => (
        <span key={id} className="combat-rune-artwork__pulse" data-tone={tone} aria-hidden="true"
          style={{ animationDelay: `${delay}ms`, animationDuration: `${duration}ms` }} />
      ))}
    </span>
  );
}
