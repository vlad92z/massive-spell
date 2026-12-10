import type { CSSProperties } from 'react';
import { FIRE_FLARE_MS } from './combatBoardMotion';
import './FireFlare.css';

export function FireFlare({ delay }: { delay: number }) {
  return (
    <span className="combat-fire-flare" aria-hidden="true" style={{
      '--flare-delay': `${delay}ms`, '--flare-duration': `${FIRE_FLARE_MS}ms`,
    } as CSSProperties}>
      <span /><span /><span /><span /><span /><span /><span />
    </span>
  );
}
