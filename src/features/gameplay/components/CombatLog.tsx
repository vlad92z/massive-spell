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
    case 'effect-triggered':
      return `${cardName} (${square}) triggered ${triggerLabels[event.trigger]}.`;
    case 'power-changed':
      return `${cardName} ${event.amount < 0 ? 'lost' : 'gained'} ${Math.abs(event.amount)} Power · ${event.power} Power now.`;
    case 'shield-granted':
      return `${cardName} (${square}) gained ${event.amount} Shield · ${event.shield} Shield now.`;
    case 'no-destroy-targets':
      return `${cardName} had no eligible Destroy targets.`;
    case 'no-effect-targets':
      return `${cardName} had no eligible ${event.effect === 'return' ? 'Return' : 'Shield'} targets.`;
    case 'cards-drawn':
      return `${match.sides[event.seat].name} drew ${event.amount} ${event.amount === 1 ? 'card' : 'cards'}${event.overflow ? ` · ${event.overflow} sent to discard` : ''}.`;
    case 'cards-discarded':
      return `${match.sides[event.seat].name} discarded ${event.amount} ${event.amount === 1 ? 'card' : 'cards'}.`;
    case 'card-returned':
      return `${cardName} (${square}) returned to ${match.sides[event.owner].name}’s ${event.destination === 'hand' ? 'hand' : 'discard because their hand was full'}.`;
    case 'self-damage-committed':
      return `${match.sides[event.seat].name} took a ${event.amount}-damage self-hit.`;
    case 'health-healed':
      return `${match.sides[event.seat].name} healed ${event.amount} HP · ${event.healthLeft} HP now.`;
    case 'health-damaged':
      return `${match.sides[event.defender].name} took ${event.amount} HP damage · ${event.healthLeft} HP left.`;
    case 'match-ended': {
      const outcome = event.result.winner ? `${match.sides[event.result.winner].name} won.` : 'Draw.';
      return event.result.reason === 'timeout' ? `Round limit reached. ${outcome}` : outcome;
    }
  }
}

export function CombatLog({ match, catalog }: { match: SharedMatch; catalog: CombatCatalog }) {
  const eventDepth = new Map<string, number>();
  for (const { events } of match.combatLog) {
    for (const event of events) {
      eventDepth.set(event.id, event.parentEventId ? (eventDepth.get(event.parentEventId) ?? 0) + 1 : 0);
    }
  }
  return (
    <aside aria-label="Combat log" tabIndex={0} className="pixel-panel max-h-86 min-h-0 overflow-y-auto p-3">
      <h2 className="font-pixel text-sm text-[#f2c14e]">Combat Log</h2>
      <ol className="mt-2 space-y-2 text-sm" reversed>
        {[...match.combatLog].reverse().map((entry, index) => (
          <li key={match.combatLog.length - index} className="border-t border-[#7c735a]/50 pt-2">
            <p className="font-bold">Turn {entry.turn} · {match.sides[entry.seat].name} · {actionLabels[entry.action]}</p>
            <ul className="mt-0.5 space-y-0.5">
              {entry.events.map((event) => (
                <li key={event.id} data-event-id={event.id} data-parent-event-id={event.parentEventId}
                  style={{ paddingInlineStart: `${Math.min(eventDepth.get(event.id) ?? 0, 4) * 0.6}rem` }}>
                  {describeEvent(event, match, catalog)}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </aside>
  );
}

const actionLabels = { 'start-turn': 'Start Turn', 'end-turn': 'End Turn', 'place-card': 'Play', 'select-target': 'Select Target' };
const triggerLabels = { cast: 'Cast', 'start-turn': 'Start of Turn', 'end-turn': 'End of Turn', overload: 'Overload' };
