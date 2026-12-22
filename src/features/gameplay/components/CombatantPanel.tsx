import type { ReactNode } from 'react';
import wizardImage from '../../../assets/combat/portraits/wizard.jpg';
import { BASE_FOCUS } from '../../../utils/sharedCombatQueries';
import type { MonsterDefinition } from '../../../utils/monsterCatalog';
import type { CounterMotion } from './combatBoardMotion';
import { CombatCounter } from './CombatCounter';
import { CombatStatBadge } from './CombatStatBadge';
import { monsterCombatPortraits } from './combatPortraits';
import './CombatantPanel.css';

export function CombatantPanel({ label, monster, stats, points, counterMotion, children }: {
  label: 'Player' | 'Opponent';
  monster?: Pick<MonsterDefinition, 'id'>;
  points?: number;
  stats?: { health: number; power: number; focus?: number; shield: number };
  counterMotion?: { health?: CounterMotion; power?: CounterMotion };
  children?: ReactNode;
}) {
  const focus = stats?.focus;
  const image = label === 'Player' ? wizardImage : monster && monsterCombatPortraits[monster.id];

  return (
    <section aria-label={label} className="combatant-panel combat-metal-frame" data-side={label.toLowerCase()}>
      {(image || points !== undefined) && (
        <div className="combatant-panel__portrait">
          {image && <img src={image} alt="" />}
          {points !== undefined && <div className="combatant-panel__score" aria-live="polite">
            <span className="sr-only">{label}: </span>{points} <span>PTS</span>
          </div>}
          {focus !== undefined && (
            <div className="combatant-panel__focus" role="img" aria-label={`${focus} Focus`} aria-live="polite">
              {Array.from({ length: Math.max(BASE_FOCUS, focus) }, (_, index) => (
                <span key={index} className={index >= focus ? 'combatant-panel__focus-empty' : index >= BASE_FOCUS ? 'combatant-panel__focus-bonus' : undefined} aria-hidden="true">
                  <CombatStatBadge stat="focus" />
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      {stats && (
        <dl className="combatant-panel__counters">
          <div><dt className="sr-only">Health</dt><dd><CombatCounter label="Health" value={stats.health} motion={counterMotion?.health} /></dd></div>
          <div><dt className="sr-only">Shield</dt><dd><CombatCounter label="Shield" value={stats.shield} /></dd></div>
          <div><dt className="sr-only">Power</dt><dd><CombatCounter label="Power" value={stats.power} motion={counterMotion?.power} /></dd></div>
        </dl>
      )}
      {children}
    </section>
  );
}
