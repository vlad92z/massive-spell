import type { PointerEventHandler } from 'react';
import type { CombatCardDefinition, MatchSeat } from '../../../types/sharedCombat';
import type { CombatEffectDescription } from '../../../utils/sharedCombatCardDescriptions';
import { describeSharedCombatEffects } from '../../../utils/sharedCombatCardDescriptions';
import { PLAY_FOCUS_COST } from '../../../utils/sharedCombatQueries';
import { CombatCounter } from './CombatCounter';
import { CombatRuneArtwork } from './CombatRuneArtwork';
import { CombatStatBadge } from './CombatStatBadge';
import './SharedRuneCard.css';

function renderText(text: string) {
  return text.split(/(\b(?:\d+\s+)?(?:Power|Shield|Health)\b)/gi).map((part, index) => {
    const match = part.match(/^(?:(\d+)\s+)?(Power|Shield|Health)$/i);
    if (!match) return part;
    const stat = match[2].toLowerCase() as 'power' | 'shield' | 'health';
    return <CombatStatBadge key={index} stat={stat} value={match[1] === undefined ? undefined : Number(match[1])} />;
  });
}

function renderEffect(effect: CombatEffectDescription) {
  if (typeof effect === 'string') return <span className="shared-rune-card__inline-stats">{renderText(effect)}</span>;
  return (
    <span className="shared-rune-card__stat-effect">
      {effect.action} <CombatStatBadge stat={effect.stat} value={effect.amount} />
    </span>
  );
}

interface SharedRuneCardProps {
  card: CombatCardDefinition;
  size: 'hand' | 'compact';
  powerOnly?: boolean;
  owner?: MatchSeat;
  isSelected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  onPointerDown?: PointerEventHandler<HTMLButtonElement>;
}

export function SharedRuneCard({ card, size, owner, powerOnly, isSelected = false, disabled, onClick, onPointerDown }: SharedRuneCardProps) {
  const { consume, castEffects, passive } = describeSharedCombatEffects(card);
  const frame = {
    className: `shared-rune-card shared-rune-card--${size}`,
    'data-discipline': card.disciplineId,
  };
  const content = (
    <>
      <span className="shared-rune-card__artwork">
        <CombatRuneArtwork cardId={card.id} owner={owner} />
        <span className="shared-rune-card__stats">
          <CombatCounter label="Power" value={card.power} staticValue />
          {!powerOnly && <CombatCounter label="Shield" value={card.shield} staticValue />}
        </span>
        {!powerOnly && <span className="shared-rune-card__cost" role="img" aria-label={`Costs ${PLAY_FOCUS_COST} Focus`}>
          {Array.from({ length: PLAY_FOCUS_COST }, (_, index) => <CombatStatBadge key={index} stat="focus" />)}
        </span>}
      </span>
      <span className="shared-rune-card__box shared-rune-card__title font-pixel">{card.name}</span>
      <span className="shared-rune-card__box shared-rune-card__effects">
        {consume && <span><strong>Consume</strong> {consume}</span>}
        {castEffects.map((effect, index) => <span key={index}>{renderEffect(effect)}</span>)}
      </span>
      <span className="shared-rune-card__box shared-rune-card__effects shared-rune-card__effects--passive">
        {passive && <span><strong>{renderText(passive.trigger)}:</strong> {renderEffect(passive.text)}</span>}
      </span>
    </>
  );

  if (onClick) {
    return (
      <button {...frame} type="button" disabled={disabled} aria-pressed={isSelected} onClick={onClick}
        onPointerDown={onPointerDown}>
        {content}
      </button>
    );
  }

  return <div {...frame}>{content}</div>;
}
