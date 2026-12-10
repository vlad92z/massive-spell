import type { CSSProperties } from 'react';
import { createRandomStream } from '../../../utils/randomStream';
import { VOID_SMOKE_MS, type HandCardBounds } from './combatBoardMotion';
import './VoidSmoke.css';

function createSmokeParticles() {
  const { next } = createRandomStream(42);
  const between = (min: number, max: number) => min + next() * (max - min);
  const percent = (value: number) => `${Math.round(value)}%`;

  return Array.from({ length: 28 }, (_, index) => {
    const inCore = index < 9;
    const left = inCore ? between(37, 63) : between(21, 79);
    const top = inCore ? between(36, 64) : between(25, 77);
    const start = inCore ? 0 : Math.round(between(12, 90));
    return {
      key: index,
      style: {
        left: percent(left),
        top: percent(top),
        width: percent(inCore ? between(22, 32) : between(10, 23)),
        aspectRatio: between(0.7, 1.85).toFixed(2),
        animationDuration: `${Math.round(between(300, VOID_SMOKE_MS - start))}ms`,
        '--puff-delay': `${start}ms`,
        '--puff-opacity': (inCore ? between(0.78, 1) : between(0.38, 0.86)).toFixed(2),
        '--puff-spread': between(1.18, 1.8).toFixed(2),
        '--puff-rotation': `${Math.round(between(-50, 50))}deg`,
        '--drift-x': percent((left - 50) * 2.8 + between(-55, 55)),
        '--drift-y': percent((top - 50) * 1.5 + between(-150, -20)),
      } as CSSProperties,
    };
  });
}

const smokeParticles = createSmokeParticles();

export function VoidSmoke({ delay = 0, bounds }: { delay?: number; bounds?: HandCardBounds }) {
  const style = {
    left: bounds?.left,
    top: bounds?.top,
    width: bounds?.width,
    height: bounds?.height,
    '--smoke-delay': `${delay}ms`,
  } as CSSProperties;

  return (
    <span aria-hidden="true" className="combat-void-smoke" data-hand={bounds ? true : undefined} style={style}>
      {smokeParticles.map(({ key, style }) => <span key={key} style={style} />)}
    </span>
  );
}
