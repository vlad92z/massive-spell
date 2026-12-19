import { useLayoutEffect, useState } from 'react';
import { animate, useMotionValue, useMotionValueEvent } from 'framer-motion';
import type { CounterMotion } from './combatBoardMotion';
import './CombatantPanel.css';

const reelDigits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0];

export function CombatCounter({ label, value, motion, staticValue = false }: {
  label: 'Health' | 'Power' | 'Shield';
  value: number;
  motion?: CounterMotion;
  staticValue?: boolean;
}) {
  const counter = useMotionValue(value);
  const [displayed, setDisplayed] = useState(value);
  useMotionValueEvent(counter, 'change', setDisplayed);

  useLayoutEffect(() => {
    if (staticValue || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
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
  }, [counter, motion, staticValue, value]);

  const current = staticValue ? value : displayed;
  const magnitude = Math.abs(current);
  const digitCount = String(Math.floor(Math.max(magnitude, Math.abs(motion?.to ?? value)))).length;

  return (
    <span className="combat-counter" data-stat={label.toLowerCase()} title={label}>
        <span className="sr-only">{value} {label}</span>
        <span className="combat-counter__window" aria-hidden="true">
          {current < 0 && <span>−</span>}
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
    </span>
  );
}

