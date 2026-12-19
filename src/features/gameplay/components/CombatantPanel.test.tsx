import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CombatantPanel } from './CombatantPanel';

describe('CombatantPanel', () => {
  it.each([[0, 6], [3, 3], [6, 0], [8, 0]])('shows %i Focus with %i hollow balls', (focus, empty) => {
    const html = renderToStaticMarkup(<CombatantPanel label="Player" stats={{ health: 75, shield: 0, power: 0, focus }} />);
    expect(html).toContain(`aria-label="${focus} Focus"`);
    expect(html.match(/combat-stat-badge--focus/g)).toHaveLength(Math.max(6, focus));
    expect((html.match(/combatant-panel__focus-empty/g) ?? [])).toHaveLength(empty);
    expect((html.match(/combatant-panel__focus-bonus/g) ?? [])).toHaveLength(Math.max(0, focus - 6));
    expect(html).not.toContain('data-stat="focus"');
    expect(html).not.toContain('<h2');
  });
});
