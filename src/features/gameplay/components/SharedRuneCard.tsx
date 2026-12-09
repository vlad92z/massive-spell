import type { CombatCardDefinition } from '../../../types/sharedCombat';
import type { CombatEffectDescription } from '../../../utils/sharedCombatCardDescriptions';
import { describeSharedCombatEffects } from '../../../utils/sharedCombatCardDescriptions';
import { STARTER_CARD_MEDIA } from '../../../utils/sharedCombatCatalog';
import { CombatStatBadge } from './CombatStatBadge';
import './SharedRuneCard.css';

const cardArt: Readonly<Record<string, { cardImageSrc: string }>> = STARTER_CARD_MEDIA;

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
  isSelected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

export function SharedRuneCard({ card, size, isSelected = false, disabled, onClick }: SharedRuneCardProps) {
  const { consume, castEffects, passive } = describeSharedCombatEffects(card);
  const frame = {
    className: `shared-rune-card shared-rune-card--${size}`,
    'data-discipline': card.disciplineId,
  };
  const content = (
    <>
      <span className="shared-rune-card__box shared-rune-card__header">
        <CombatStatBadge stat="power" value={card.power} />
        <span className="shared-rune-card__title font-pixel">{card.name}</span>
      </span>
      <span className="shared-rune-card__artwork">
        <img className="shared-rune-card__art" src={cardArt[card.id].cardImageSrc} alt="" />
      </span>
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
      <button {...frame} type="button" disabled={disabled} aria-pressed={isSelected} onClick={onClick}>
        {content}
      </button>
    );
  }

  return <div {...frame}>{content}</div>;
}
