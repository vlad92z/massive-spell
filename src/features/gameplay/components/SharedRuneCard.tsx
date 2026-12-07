import type { CombatCardDefinition } from '../../../types/sharedCombat';
import { describeSharedCombatEffects } from '../../../utils/sharedCombatCardDescriptions';
import { STARTER_CARD_MEDIA } from '../../../utils/sharedCombatCatalog';
import './SharedRuneCard.css';

const cardArt: Readonly<Record<string, { cardImageSrc: string }>> = STARTER_CARD_MEDIA;

interface SharedRuneCardProps {
  card: CombatCardDefinition;
  size: 'hand' | 'compact';
  isSelected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

export function SharedRuneCard({ card, size, isSelected = false, disabled, onClick }: SharedRuneCardProps) {
  const { consume, cast, passive } = describeSharedCombatEffects(card);
  const frame = {
    className: `shared-rune-card shared-rune-card--${size}`,
    'data-discipline': card.disciplineId,
  };
  const content = (
    <>
      <span className="shared-rune-card__title font-pixel">{card.name}</span>
      <span className="shared-rune-card__artwork">
        <img className="shared-rune-card__art" src={cardArt[card.id].cardImageSrc} alt="" />
      </span>
      <span className="shared-rune-card__effects">
        {consume && <span><strong>Consume</strong> {consume}</span>}
        {cast && <span><strong>Cast</strong> {cast}</span>}
      </span>
      <span className="shared-rune-card__effects shared-rune-card__effects--passive">
        {passive && <span><strong>{passive.trigger}</strong> {passive.text}</span>}
      </span>
      <span className="shared-rune-card__stats font-pixel">
        <span className="shared-rune-card__stat shared-rune-card__stat--power">
          {card.power}<span className="sr-only"> Power</span>
        </span>
        {card.shield > 0 && (
          <span className="shared-rune-card__stat shared-rune-card__stat--shield">
            {card.shield}<span className="sr-only"> Shield</span>
          </span>
        )}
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
