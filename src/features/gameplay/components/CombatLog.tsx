import { useId, useRef } from 'react';
import type { CombatCatalog, CombatLogEvent, SharedMatch } from '../../../types/sharedCombat';

type CombatLogProps = { match: SharedMatch; catalog: CombatCatalog };

function describeEvent(event: CombatLogEvent, match: SharedMatch, catalog: CombatCatalog): string {
  const cardName = 'cardId' in event ? catalog.cards[match.cards[event.cardId].definitionId].name : '';
  const square = 'position' in event ? `R${event.position.row + 1} C${event.position.column + 1}` : '';
  switch (event.type) {
    case 'card-played':
      return `${cardName} placed at ${square}.`;
    case 'turn-passed': return 'No legal play. Turn passed.';
    case 'attack-skipped':
      return 'Opening attack skipped.';
    case 'attack-committed':
      return `Attacked ${match.sides[event.defender].name} with ${event.power} Power.`;
    case 'shield-blocked':
      return `${match.sides[event.defender].name} blocked ${event.amount} damage with Shield.`;
    case 'shield-absorbed': {
      const recipient = 'defender' in event ? match.sides[event.defender].name : `${cardName} (${square})`;
      return `${recipient} absorbed ${event.amount} damage · ${event.shieldLeft} Shield left.`;
    }
    case 'card-removed':
      if (event.reason === 'shield-break') return `${cardName} (${square}) went to discard when its Shield broke.`;
      if (event.reason === 'destroy' && event.sourceId === event.cardId) return `${cardName} (${square}) destroyed itself.`;
      return `${cardName} (${square}) was ${event.reason === 'consume' ? 'consumed' : 'destroyed'}${event.sourceId
        ? ` by ${catalog.cards[match.cards[event.sourceId].definitionId].name}` : ''}.`;
    case 'effect-triggered':
      return `${cardName} (${square}) triggered ${triggerLabels[event.trigger]}.`;
    case 'power-changed':
      return `${cardName} ${event.amount < 0 ? 'lost' : 'gained'} ${Math.abs(event.amount)} Power · ${event.power} Power now.`;
    case 'focus-changed':
      return event.amount === 0 ? `${match.sides[event.seat].name} stayed at ${event.focus} Focus.`
        : `${match.sides[event.seat].name} ${event.amount < 0 ? 'lost' : 'gained'} ${Math.abs(event.amount)} Focus · ${event.focus} Focus now.`;
    case 'shield-granted': {
      const recipient = 'seat' in event ? match.sides[event.seat].name : `${cardName} (${square})`;
      return `${recipient} gained ${event.amount} Shield · ${event.shield} Shield now.`;
    }
    case 'shield-lost':
      return `${match.sides[event.seat].name} lost ${event.amount} Shield · ${event.shield} Shield left.`;
    case 'no-destroy-targets':
      return `${cardName} had no eligible Destroy targets.`;
    case 'no-effect-targets':
      return `${cardName} had no eligible ${event.effect === 'return' ? 'Return' : 'Shield'} targets.`;
    case 'cards-drawn':
      return `${match.sides[event.seat].name} drew ${event.amount} ${event.amount === 1 ? 'rune' : 'runes'}${event.overflow ? ` · ${event.overflow} sent to discard` : ''}.`;
    case 'cards-discarded':
      return `${match.sides[event.seat].name} discarded ${event.amount} ${event.amount === 1 ? 'rune' : 'runes'}.`;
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
      if (event.result.reason === 'timeout') return `Round limit reached. ${outcome}`;
      if (event.result.reason === 'stalemate') return `Both sides passed without changing the board. ${outcome}`;
      return outcome;
    }
  }
}

export function CombatLog({ match, catalog, inDialog = false }: CombatLogProps & { inDialog?: boolean }) {
  const eventDepth = new Map<string, number>();
  for (const { events } of match.combatLog) {
    for (const event of events) {
      eventDepth.set(event.id, event.parentEventId ? (eventDepth.get(event.parentEventId) ?? 0) + 1 : 0);
    }
  }
  return (
    <aside aria-label={inDialog ? 'Combat log entries' : 'Combat log'} tabIndex={0}
      className={`min-h-0 overflow-y-auto p-3 ${inDialog ? 'flex-1 overscroll-contain focus-visible:outline-offset-[-4px]' : 'woodland-surface max-h-86'}`}>
      {!inDialog && <h2 className="woodland-heading text-lg">Combat Log</h2>}
      {match.combatLog.length === 0 && <p className="woodland-muted mt-2 text-sm">No combat events yet.</p>}
      <ol className="mt-2 space-y-2 text-sm" reversed>
        {[...match.combatLog].reverse().map((entry, index) => (
          <li key={match.combatLog.length - index} className="border-t border-(--woodland-line) pt-2">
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

export function CombatLogControl({ match, catalog, disabled }: CombatLogProps & { disabled: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  return (
    <>
      <button ref={trigger} type="button" aria-haspopup="dialog" disabled={disabled}
        className="woodland-button"
        onClick={() => dialog.current?.showModal()}>
        Combat Log
      </button>
      <dialog ref={dialog} aria-labelledby={titleId}
        className="woodland-panel woodland-dialog fixed inset-0 m-auto h-fit w-[calc(100%-2rem)] max-w-3xl overflow-hidden backdrop:bg-[#060c15bb] backdrop:backdrop-blur-xs"
        onClose={() => trigger.current?.focus()}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return;
          const entries = event.currentTarget.querySelector<HTMLElement>('[tabindex="0"]');
          if (event.target === (event.shiftKey ? close.current : entries)) {
            event.preventDefault();
            (event.shiftKey ? entries : close.current)?.focus();
          }
        }}>
        <div className="flex max-h-[min(46rem,calc(90dvh-6px))] min-h-[min(28rem,calc(90dvh-6px))] flex-col p-3 sm:p-5">
          <header className="flex shrink-0 items-center justify-between gap-2 border-b border-(--woodland-line) pb-3">
            <h2 id={titleId} className="woodland-heading text-2xl sm:text-3xl">Combat Log</h2>
            <button ref={close} type="button"
              className="woodland-button"
              onClick={() => dialog.current?.close()}>
              Close
            </button>
          </header>
          <CombatLog match={match} catalog={catalog} inDialog />
        </div>
      </dialog>
    </>
  );
}

const actionLabels = { 'start-turn': 'Start Turn', 'end-turn': 'End Turn', 'place-card': 'Play', 'select-target': 'Select Target', 'draw-card': 'Draw' };
const triggerLabels = { cast: 'Cast', 'start-turn': 'Start of Turn', 'end-turn': 'End of Turn', overload: 'Overload', discard: 'a discard passive', 'shield-gained': 'a Shield gain passive', 'shielded-play': 'a shielded play passive', 'life-destroyed': 'a Life destruction passive', 'friendly-play': 'a friendly play passive' };
