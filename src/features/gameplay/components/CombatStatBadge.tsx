import './CombatStatBadge.css';

export function CombatStatBadge({ stat, value }: { stat: 'power' | 'shield' | 'focus' | 'health'; value?: number }) {
  return (
    <span className={`combat-stat-badge combat-stat-badge--${stat} font-pixel`}>
      {value}<span className="sr-only"> {stat}</span>
    </span>
  );
}
