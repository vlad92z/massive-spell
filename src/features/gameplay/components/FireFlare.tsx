import type { CSSProperties } from 'react';
import './FireFlare.css';

export function FireFlare({ delay, duration }: { delay: number; duration: number }) {
  return (
    <span className="combat-fire-flare" aria-hidden="true" style={{
      '--flare-delay': `${delay}ms`, '--flare-duration': `${duration}ms`,
    } as CSSProperties}>
      <span /><span /><span /><span /><span /><span /><span />
    </span>
  );
}
