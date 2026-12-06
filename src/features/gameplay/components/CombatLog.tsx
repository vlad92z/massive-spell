import type { CombatCatalog, CombatLogEvent, SharedMatch } from '../../../types/sharedCombat';

function describeEvent(event: CombatLogEvent, match: SharedMatch, catalog: CombatCatalog): string {
  const cardName = 'cardId' in event ? catalog.cards[match.cards[event.cardId].definitionId].name : '';
  const square = 'position' in event ? `R${event.position.row + 1} C${event.position.column + 1}` : '';
  switch (event.type) {
    case 'card-played':
      return `${cardName} placed at ${square}.`;
    case 'attack-skipped':
      return 'Opening attack skipped.';
    case 'attack-committed':
      return `Attacked ${match.sides[event.defender].name} with ${event.power} Power.`;
    case 'shield-absorbed':
      return `${cardName} (${square}) absorbed ${event.amount} damage · ${event.shieldLeft} Shield left.`;
    case 'card-removed':
      if (event.reason === 'shield-break') return `${cardName} (${square}) went to discard when its Shield broke.`;
      return `${cardName} (${square}) was ${event.reason === 'consume' ? 'consumed' : 'destroyed'}${event.sourceId
        ? ` by ${catalog.cards[match.cards[event.sourceId].definitionId].name}` : ''}.`;
    case 'power-changed':
      return `${cardName} ${event.amount < 0 ? 'lost' : 'gained'} ${Math.abs(event.amount)} Power · ${event.power} Power now.`;
    case 'no-destroy-targets':
      return `${cardName} had no eligible Destroy targets.`;
    case 'health-damaged':
      return `${match.sides[event.defender].name} took ${event.amount} HP damage · ${event.healthLeft} HP left.`;
    case 'match-ended': {
      const outcome = event.result.winner ? `${match.sides[event.result.winner].name} won.` : 'Draw.';
      return event.result.reason === 'timeout' ? `Round limit reached. ${outcome}` : outcome;
    }
  }
}

export function CombatLog({ match, catalog }: { match: SharedMatch; catalog: CombatCatalog }) {
  return (
    <aside aria-label="Combat log" tabIndex={0} className="pixel-panel max-h-86 min-h-0 overflow-y-auto p-3">
      <h2 className="font-pixel text-sm text-[#f2c14e]">Combat Log</h2>
      <ol className="mt-2 space-y-2 text-sm" reversed>
        {[...match.combatLog].reverse().map((entry, index) => (
          <li key={match.combatLog.length - index} className="border-t border-[#7c735a]/50 pt-2">
            <p className="font-bold">Turn {entry.turn} · {match.sides[entry.seat].name} · {actionLabels[entry.action]}</p>
            <ul className="mt-0.5 space-y-0.5">
              {entry.events.map((event, eventIndex) => (
                <li key={eventIndex}>{describeEvent(event, match, catalog)}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </aside>
  );
}

const actionLabels = { 'end-turn': 'End Turn', 'place-card': 'Play', 'select-target': 'Select Target' };
