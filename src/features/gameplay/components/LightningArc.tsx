import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import type { BoardPosition } from '../../../types/sharedCombat';
import { LIGHTNING_ARC_MS, LIGHTNING_REACH_MS, type LightningArcMotion } from './combatBoardMotion';
import './LightningArc.css';

const bolt = 'M0 0 L12 -3 L20 2 L34 -7 L43 5 L56 -2 L63 4 L76 -5 L84 1 L91 -3 L100 0';

export function LightningArc({ arc, getSocket }: {
  arc: LightningArcMotion;
  getSocket: (position: BoardPosition) => Element | null | undefined;
}) {
  const groupRef = useRef<SVGGElement>(null);

  useLayoutEffect(() => {
    const group = groupRef.current;
    const from = 'bounds' in arc.from ? arc.from.bounds : getSocket(arc.from.position)?.getBoundingClientRect();
    const to = getSocket(arc.to)?.getBoundingClientRect();
    if (!group || !from || !to) return;

    const endX = to.left + to.width / 2;
    const endY = to.top + to.height / 2;
    const sourceX = from.left + from.width / 2;
    const sourceY = from.top + from.height / 2;
    // An Overload can hit the rune that consumed it in the same square.
    const sameSquare = sourceX === endX && sourceY === endY;
    const startX = sameSquare ? sourceX - from.width * 0.28 : sourceX;
    const startY = sameSquare ? sourceY - from.height * 0.32 : sourceY;
    const dx = endX - startX;
    const dy = endY - startY;
    const distance = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx) * 180 / Math.PI;
    group.setAttribute('transform', `translate(${startX} ${startY}) rotate(${angle}) scale(${distance / 100} ${Math.min(1, distance / 50)})`);
    group.setAttribute('visibility', distance > 0 ? 'visible' : 'hidden');
  }, [arc, getSocket]);

  return (
    <svg className="combat-lightning-arc" aria-hidden="true" style={{
      '--lightning-delay': `${arc.delay}ms`,
      '--lightning-reach': `${LIGHTNING_REACH_MS}ms`,
      '--lightning-duration': `${LIGHTNING_ARC_MS}ms`,
    } as CSSProperties}>
      <g ref={groupRef} visibility="hidden">
        <path className="combat-lightning-arc__halo" d={bolt} pathLength={1} vectorEffect="non-scaling-stroke" />
        <path className="combat-lightning-arc__fork" d="M34 -7 L48 -13 L52 -9 L64 -14 M63 4 L70 12 L77 9 L87 14" pathLength={1} vectorEffect="non-scaling-stroke" />
        <path className="combat-lightning-arc__core" d={bolt} pathLength={1} vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}
