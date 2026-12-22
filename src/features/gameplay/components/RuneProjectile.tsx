import type { CSSProperties } from 'react';
import { RUNE_FADE_MS, RUNE_TRAVEL_MS, type ProjectileDiscipline } from './combatBoardMotion';
import './RuneProjectile.css';

export function RuneProjectile({ discipline, travelMs = RUNE_TRAVEL_MS, durationMs = RUNE_TRAVEL_MS + RUNE_FADE_MS }: {
  discipline: ProjectileDiscipline;
  travelMs?: number;
  durationMs?: number;
}) {
  switch (discipline) {
    case 'fire':
    case 'void':
    case 'life': return <span className="combat-fireball" data-discipline={discipline} />;
    case 'frost': return <span className="combat-icicle"><span /></span>;
    case 'wind': return (
      <span className="combat-wind-projectile" style={{
        '--projectile-travel': `${travelMs}ms`, '--projectile-duration': `${durationMs}ms`,
      } as CSSProperties}>
        <span /><span /><span />
      </span>
    );
  }
}
