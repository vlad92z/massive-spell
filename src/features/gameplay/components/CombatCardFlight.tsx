import { useLayoutEffect, useRef } from 'react';
import type { CombatCardDefinition, MatchSeat } from '../../../types/sharedCombat';
import type { HandCardBounds } from './combatBoardMotion';
import { SharedRuneCard } from './SharedRuneCard';

export interface CardFlightFrame {
  bounds: HandCardBounds;
  rotation?: number;
  height?: number;
}

export function CombatCardFlight({ card, seat, getRoute, delay, duration, keepOriginVisible }: {
  card?: CombatCardDefinition;
  seat: MatchSeat;
  getRoute: () => { from?: CardFlightFrame; to?: CardFlightFrame };
  delay: number;
  duration: number;
  keepOriginVisible?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const route = useRef(getRoute);

  useLayoutEffect(() => {
    const flight = ref.current;
    const { from, to } = route.current();
    if (!flight || !from?.bounds.width || !to?.bounds.width) return;

    const height = Math.max(from.height ?? from.bounds.height, to.height ?? to.bounds.height);
    const width = height * 5 / 7;
    const transform = ({ bounds, rotation = 0, height: frameHeight }: CardFlightFrame) => {
      const x = bounds.left + (bounds.width - width) / 2;
      const y = bounds.top + (bounds.height - height) / 2;
      const scale = frameHeight === undefined ? Math.min(bounds.width / width, bounds.height / height) : frameHeight / height;
      return `translate3d(${x}px, ${y}px, 0) rotate(${rotation}deg) scale(${scale})`;
    };
    flight.style.setProperty('--hand-card-height', `${height}px`);
    const animation = flight.animate?.([
      { transform: transform(from), opacity: 1, easing: 'cubic-bezier(0.22, 0.7, 0.4, 1)' },
      { transform: transform(to), opacity: 1 },
    ], { duration, delay, fill: keepOriginVisible ? 'backwards' : 'none' });
    return () => animation?.cancel();
  }, [delay, duration, keepOriginVisible]);

  return (
    <div ref={ref} className="combat-board__flying-artwork combat-card-flight" aria-hidden="true">
      {card ? <SharedRuneCard card={card} size="hand" />
        : <div className="shared-rune-card shared-rune-card--hand shared-rune-card--back" data-owner={seat} />}
    </div>
  );
}
