import type { CSSProperties } from 'react';
import { RUNE_FADE_MS, RUNE_TRAVEL_MS, type ProjectileDiscipline } from './combatBoardMotion';
import './RuneProjectile.css';

export function RuneProjectile({ discipline, delay = 0 }: { discipline: ProjectileDiscipline; delay?: number }) {
  switch (discipline) {
    case 'fire':
    case 'void': return <span className="combat-fireball" data-discipline={discipline} />;
    case 'frost': return <span className="combat-icicle"><span /></span>;
    case 'wind': return (
      <span className="combat-wind-projectile" style={{
        '--projectile-travel': `${RUNE_TRAVEL_MS}ms`, '--projectile-duration': `${RUNE_TRAVEL_MS + RUNE_FADE_MS}ms`,
        '--projectile-delay': `${delay}ms`,
      } as CSSProperties}>
        <span /><span /><span />
      </span>
    );
  }
}
