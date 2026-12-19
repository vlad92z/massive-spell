import { useLayoutEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { animate, useMotionValue, useMotionValueEvent } from 'framer-motion';
import wizardImage from '../../../assets/combat/portraits/wizard.jpg';
import { BASE_FOCUS } from '../../../utils/sharedCombatQueries';
import type { MonsterDefinition } from '../../../utils/monsterCatalog';
import type { CounterMotion } from './combatBoardMotion';
import { CombatStatBadge } from './CombatStatBadge';
import { monsterCombatPortraits } from './combatPortraits';
import './CombatantPanel.css';

const reelDigits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0];

function CombatCounter({ label, value, motion }: {
  label: 'Health' | 'Power' | 'Shield';
  value: number;
  motion?: CounterMotion;
}) {
  const counter = useMotionValue(value);
  const [displayed, setDisplayed] = useState(value);
  useMotionValueEvent(counter, 'change', setDisplayed);

  useLayoutEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      counter.set(value);
      return;
    }

    if (motion) counter.set(motion.from);
    const target = motion?.to ?? value;
    if (counter.get() === target) return;
    const animation = animate(counter, target, motion
      ? { duration: motion.duration / 1000, delay: motion.delay / 1000, ease: 'linear' }
      : { duration: 0.36, ease: 'easeOut' });
    return () => animation.stop();
  }, [counter, motion, value]);

  const magnitude = Math.abs(displayed);
  const digitCount = String(Math.floor(Math.max(magnitude, Math.abs(motion?.to ?? value)))).length;

  return (
    <div className="combat-counter" data-stat={label.toLowerCase()} title={label}>
      <dt className="sr-only">{label}</dt>
      <dd>
        <span className="sr-only">{value}</span>
        <span className="combat-counter__window" aria-hidden="true">
          {displayed < 0 && <span>−</span>}
          {Array.from({ length: digitCount }, (_, index) => {
            const digit = digitCount - index - 1;
            const place = 10 ** digit;
            // Higher reels move only as the previous place rolls through nine.
            const offset = Math.floor(magnitude / place) % 10 + Math.max(0, magnitude % place - (place - 1));
            return (
              <span className="combat-counter__reel" key={digit}>
                <span className="combat-counter__strip" style={{ transform: `translateY(${-offset}em)` }}>
                  {reelDigits.map((number, index) => <span key={index}>{number}</span>)}
                </span>
              </span>
            );
          })}
        </span>
      </dd>
    </div>
  );
}

export function CombatantPanel({ label, monster, stats, counterMotion, children }: {
  label: 'Player' | 'Opponent';
  monster?: Pick<MonsterDefinition, 'id'>;
  stats?: { health: number; power: number; focus: number; shield: number };
  counterMotion?: { health?: CounterMotion; power?: CounterMotion };
  children?: ReactNode;
}) {
  const image = label === 'Player' ? wizardImage : monster && monsterCombatPortraits[monster.id];

  return (
    <section aria-label={label} className="combatant-panel combat-metal-frame" data-side={label.toLowerCase()}>
      {image && (
        <div className="combatant-panel__portrait">
          <img src={image} alt="" />
          {stats && (
            <div className="combatant-panel__focus" role="img" aria-label={`${stats.focus} Focus`} aria-live="polite">
              {Array.from({ length: BASE_FOCUS }, (_, index) => (
                <span key={index} className={index >= stats.focus ? 'combatant-panel__focus-empty' : undefined} aria-hidden="true">
                  <CombatStatBadge stat="focus" />
                </span>
              ))}
              {stats.focus > BASE_FOCUS && <span className="combatant-panel__focus-extra" aria-hidden="true">+{stats.focus - BASE_FOCUS}</span>}
            </div>
          )}
        </div>
      )}
      {stats && (
        <dl className="combatant-panel__counters">
          <CombatCounter label="Health" value={stats.health} motion={counterMotion?.health} />
          <CombatCounter label="Shield" value={stats.shield} />
          <CombatCounter label="Power" value={stats.power} motion={counterMotion?.power} />
        </dl>
      )}
      {children}
    </section>
  );
}
