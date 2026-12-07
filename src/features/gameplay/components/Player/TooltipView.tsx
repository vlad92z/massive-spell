/**
 * TooltipView - displays the current combat hand as playable rune cards.
 */

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useGameplayActions } from '../../../../hooks/useGameActions';
import { useCombatZoneState, usePendingRuneTargetState } from '../../../../hooks/useGameState';
import { buildRuneTooltipCards } from '../../../../utils/tooltipCards';
import { CardView } from './CardView';
import { getHandCardRotation } from './handCardLayout';

const DEFAULT_CARD_WIDTH = 230;

export function TooltipView() {
  const { hand, selectedHandRuneId } = useCombatZoneState();
  const pendingTarget = usePendingRuneTargetState();
  const { selectHandRune } = useGameplayActions();

  const handCards = useMemo(() => {
    const cards = buildRuneTooltipCards(hand);
    return hand.flatMap((rune, index) => {
      const card = cards[index];
      return card ? [{ rune, card }] : [];
    });
  }, [hand]);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [measuredCardWidth, setMeasuredCardWidth] = useState<number>(DEFAULT_CARD_WIDTH);
  const [containerWidth, setContainerWidth] = useState<number>(0);

  const firstCardId = handCards[0]?.card.id ?? null;

  useLayoutEffect(() => {
    const measure = () => {
      const nextCardWidth = cardRef.current?.getBoundingClientRect().width;
      const nextContainerWidth = containerRef.current?.getBoundingClientRect().width;

      if (typeof nextCardWidth === 'number' && nextCardWidth > 0) {
        setMeasuredCardWidth(nextCardWidth);
      }

      if (typeof nextContainerWidth === 'number' && nextContainerWidth > 0) {
        setContainerWidth(nextContainerWidth);
      }
    };

    if (typeof window === 'undefined') {
      return undefined;
    }

    measure();
    const handleResize = () => measure();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [handCards.length, firstCardId]);

  const availableWidth = Math.max(measuredCardWidth, containerWidth - 24);
  const minOverlap = Math.round(measuredCardWidth * 0.08);
  const maxOverlap = Math.round(measuredCardWidth * 0.52);
  const requiredOverlap = handCards.length > 1
    ? measuredCardWidth - (availableWidth - measuredCardWidth) / (handCards.length - 1)
    : 0;
  const overlapAmount = handCards.length > 1
    ? Math.min(maxOverlap, Math.max(minOverlap, Math.round(requiredOverlap)))
    : 0;
  const overlapOffset = -overlapAmount;

  return (
    <div ref={containerRef} className="flex h-full w-full items-center justify-center overflow-visible px-1 py-4">
      {handCards.map(({ rune, card }, index) => {
        const rotation = getHandCardRotation(handCards.length, index);
        const isSelected = selectedHandRuneId === rune.id;
        return (
          <div
            key={card.id}
            className="h-full flex-none"
            style={{ //This makes sure the cards overlap and are rotated
              marginLeft: index === 0 ? 0 : overlapOffset,
              zIndex: handCards.length - index,
              transform: `rotate(${rotation}deg)`,
            }}
            ref={index === 0 ? cardRef : null}
          >
            <CardView
              title={card.title}
              imageSrc={card.imageSrc}
              manaCost={card.manaCost}
              description={card.description}
              runeTypes={card.runeTypes}
              variant={card.variant}
              size="hand"
              isSelected={isSelected}
              disabled={Boolean(pendingTarget)}
              onClick={() => selectHandRune(rune.id)}
            />
          </div>
        );
      })}
    </div>
  );
}
