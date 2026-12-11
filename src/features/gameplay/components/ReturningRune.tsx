import { useLayoutEffect, useRef } from 'react';
import type { BoardPosition, CombatCardDefinition, MatchSeat } from '../../../types/sharedCombat';
import { getHandCardRotation } from './Player/handCardLayout';
import { SharedRuneCard } from './SharedRuneCard';
import { RUNE_RETURN_MS } from './combatBoardMotion';

export function ReturningRune({ card, position, owner, index, handSize, delay, getSocket, getHandCard }: {
  card: CombatCardDefinition;
  position: BoardPosition;
  owner: MatchSeat;
  index: number;
  handSize: number;
  delay: number;
  getSocket: (position: BoardPosition) => Element | null | undefined;
  getHandCard: (seat: MatchSeat, index: number) => HTMLElement | null | undefined;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const artwork = ref.current;
    const from = getSocket(position)?.getBoundingClientRect();
    const target = getHandCard(owner, index);
    if (!artwork || !from?.width || !target?.offsetHeight || !target.offsetWidth) return;

    const to = target.getBoundingClientRect();
    const height = target.offsetHeight;
    const width = target.offsetWidth;
    const startX = from.left + from.width / 2 - width / 2;
    const startY = from.top + from.height / 2 - height / 2;
    const endX = to.left + (to.width - width) / 2;
    const endY = to.top + (to.height - height) / 2;
    const scale = Math.min(from.width / width, from.height / height) * 0.92;
    const rotation = getHandCardRotation(handSize, index);
    const transform = (x: number, y: number, angle: number, size: number) => (
      `translate3d(${x}px, ${y}px, 0) rotate(${angle}deg) scale(${size})`
    );
    artwork.style.setProperty('--hand-card-height', `${height}px`);
    const animation = artwork.animate?.([
      { transform: transform(startX, startY, 0, scale), opacity: 1, easing: 'cubic-bezier(0.22, 0.7, 0.4, 1)' },
      { transform: transform(endX, endY, rotation, 1), opacity: 1 },
    ], { duration: RUNE_RETURN_MS, delay });
    return () => animation?.cancel();
  }, [delay, getHandCard, getSocket, handSize, index, owner, position]);

  return (
    <div ref={ref} className="combat-board__flying-artwork combat-board__return-flight" aria-hidden="true">
      <SharedRuneCard card={card} size="hand" />
    </div>
  );
}
