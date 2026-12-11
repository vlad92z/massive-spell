import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { CombatCatalog, MatchSeat, SharedMatch } from '../../../types/sharedCombat';
import { useClickSound } from '../../../hooks/useClickSound';
import { trackEvent } from '../../../utils/mixpanel';
import { SHARED_COMBAT_CATALOG } from '../../../utils/sharedCombatCatalog';
import { SharedRuneCard } from './SharedRuneCard';
import './CombatPiles.css';

const piles = [
  { zone: 'draw', label: 'Draw', key: 'drawPile' },
  { zone: 'discard', label: 'Discard', key: 'discardPile' },
] as const;

export type CombatPile = typeof piles[number]['zone'];

const disciplineOrder = new Map(SHARED_COMBAT_CATALOG.disciplines.map(({ id }, index) => [id, index]));
const cardDefinitions: CombatCatalog['cards'] = SHARED_COMBAT_CATALOG.cards;

export function CombatPiles({ match, seat, disabled }: { match: SharedMatch; seat: MatchSeat; disabled?: boolean }) {
  const [activePile, setActivePile] = useState<typeof piles[number] | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const contents = useRef<HTMLOListElement>(null);
  const titleId = useId();
  const playClick = useClickSound();
  const side = match.sides[seat];
  const cards = activePile ? side[activePile.key].map((id) => ({
    id, definition: cardDefinitions[match.cards[id].definitionId],
  })) : [];
  if (activePile?.zone === 'draw') {
    cards.sort(({ definition: a }, { definition: b }) =>
      disciplineOrder.get(a.disciplineId)! - disciplineOrder.get(b.disciplineId)!
        || a.power - b.power || a.name.localeCompare(b.name));
  }

  useLayoutEffect(() => {
    if (!activePile) return;
    dialogRef.current?.showModal();
    close.current?.focus();
  }, [activePile]);

  return (
    <div className="combat-piles" data-seat={seat} role="group" aria-label={seat === 'player' ? 'Player piles' : 'Opponent piles'}>
      {piles.map((pile) => {
        const count = side[pile.key].length;
        const label = `${pile.label} pile, ${count} ${count === 1 ? 'rune' : 'runes'}`;
        const face = (
          <span className="shared-rune-card shared-rune-card--hand shared-rune-card--back combat-piles__back"
            data-owner={seat} data-pile={pile.zone} data-empty={count === 0 || undefined} aria-hidden="true">
            <span className="combat-piles__count">{count}</span>
          </span>
        );
        return seat === 'opponent'
          ? <div key={pile.zone} className="combat-piles__stack" role="img" aria-label={label}>{face}</div>
          : <button key={pile.zone} type="button" className="combat-piles__stack" disabled={disabled}
              aria-label={label} aria-haspopup="dialog" onClick={(event) => {
                trigger.current = event.currentTarget;
                playClick();
                setActivePile(pile);
                trackEvent('Inspect Combat Pile', { pile: pile.zone });
              }}>{face}</button>;
      })}
      {activePile && (
        <dialog ref={dialogRef} aria-labelledby={titleId} className="woodland-panel woodland-dialog combat-pile-dialog"
          onClose={() => {
            setActivePile(null);
            trigger.current?.focus();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) event.currentTarget.close();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') event.stopPropagation();
            if (event.key !== 'Tab') return;
            if (!contents.current || (event.shiftKey ? event.target === close.current : event.target === contents.current)) {
              event.preventDefault();
              (event.shiftKey ? contents.current ?? close.current : close.current)?.focus();
            }
          }}>
          <div className="combat-pile-dialog__inner">
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-(--woodland-line) pb-3">
              <h2 id={titleId} className="woodland-heading text-2xl sm:text-3xl">{activePile.label} pile ({cards.length})</h2>
              <button ref={close} type="button" className="woodland-button" onClick={() => {
                playClick();
                dialogRef.current?.close();
              }}>Close</button>
            </header>
            {cards.length > 0 ? (
              <ol ref={contents} tabIndex={0} aria-label={`${activePile.label} pile runes`} className="combat-pile-dialog__cards">
                {cards.map(({ id, definition }) => <li key={id}><SharedRuneCard card={definition} size="compact" /></li>)}
              </ol>
            ) : <p className="woodland-muted py-4">This pile is empty.</p>}
          </div>
        </dialog>
      )}
    </div>
  );
}
