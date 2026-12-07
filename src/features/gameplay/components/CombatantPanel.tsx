import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { animate, useMotionValue, useMotionValueEvent } from 'framer-motion';
import type { MatchSide } from '../../../types/sharedCombat';
import './CombatantPanel.css';

const reelDigits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0];

function CombatCounter({ label, value }: { label: 'Health' | 'Power' | 'Focus' | 'Shield'; value: number }) {
  const counter = useMotionValue(value);
  const [displayed, setDisplayed] = useState(value);
  useMotionValueEvent(counter, 'change', setDisplayed);

  useEffect(() => {
    if (counter.get() === value) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      counter.set(value);
      return;
    }

    const animation = animate(counter, value, { duration: 0.36, ease: 'easeOut' });
    return () => animation.stop();
  }, [counter, value]);

  const magnitude = Math.abs(displayed);
  const digitCount = Math.max(2, String(Math.floor(Math.max(magnitude, Math.abs(value)))).length);

  return (
    <div className="combat-counter" data-stat={label.toLowerCase()} title={label}>
      <dt className="sr-only">{label}</dt>
      <dd>
        <span className="sr-only" aria-live={label === 'Focus' ? 'polite' : undefined}>{value}</span>
        <span className="combat-counter__window font-pixel" aria-hidden="true">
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

export function CombatantPanel({ label, side, image, power, shield, children, className }: {
  label: 'Player' | 'Opponent';
  side: MatchSide;
  image?: string;
  power: number;
  shield: number;
  children?: ReactNode;
  className: string;
}) {
  return (
    <section aria-label={label} className={`pixel-panel combatant-panel ${className}`}>
      {image && (
        <div className="combatant-panel__portrait">
          <img src={image} alt="" className="mx-auto block size-28 max-w-full object-contain [image-rendering:pixelated] sm:size-32" />
        </div>
      )}
      <h2 className="truncate font-pixel text-xs leading-tight sm:text-sm" title={side.name}>{side.name}</h2>
      <dl className="grid grid-cols-4 gap-0.5 sm:gap-1">
        <CombatCounter label="Health" value={side.health} />
        <CombatCounter label="Power" value={power} />
        <CombatCounter label="Focus" value={side.focus} />
        <CombatCounter label="Shield" value={shield} />
      </dl>
      {children}
    </section>
  );
}
