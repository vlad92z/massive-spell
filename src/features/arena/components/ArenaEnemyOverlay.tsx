import { useCallback, useEffect, useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { useClickSound } from '../../../hooks/useClickSound';
import type { CombatCardDefinition } from '../../../types/sharedCombat';
import type { ArenaMonsterDetails } from '../../../utils/arenaCatalog';
import { describeDraftRestrictions, disciplineName } from '../../../utils/draftDescriptions';
import { getSharedMonsterHealth } from '../../../utils/monsterFactory';
import { SharedRuneCard } from '../../gameplay/components/SharedRuneCard';

interface ArenaEnemyOverlayProps {
  details: ArenaMonsterDetails;
  onClose: () => void;
}

function ArenaRuneRow({ cards }: { cards: CombatCardDefinition[] }) {
  return (
    <div className="flex min-w-max gap-4 p-2">
      {cards.map((card, index) => (
        <SharedRuneCard key={`${card.id}-${index}`} card={card} size="compact" />
      ))}
    </div>
  );
}

export function ArenaEnemyOverlay({ details, onClose }: ArenaEnemyOverlayProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previouslyFocusedElementRef = useRef<HTMLElement | null>(null);
  const playClickSound = useClickSound();

  useEffect(() => {
    previouslyFocusedElementRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusFrame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());

    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      const previousElement = previouslyFocusedElementRef.current;
      if (previousElement?.isConnected) {
        window.requestAnimationFrame(() => previousElement.focus());
      }
    };
  }, []);

  const handleClose = useCallback(() => {
    playClickSound();
    onClose();
  }, [onClose, playClickSound]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation();

    if (event.key === 'Escape') {
      event.preventDefault();
      handleClose();
      return;
    }

    if (event.key === 'Tab') {
      const focusableElements = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusableElements || focusableElements.length === 0) {
        return;
      }

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    }
  };

  const handleBackdropClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) {
      handleClose();
    }
  };

  const titleId = `arena-${details.monster.id}-title`;

  return (
    <div
      className="woodland-dialog-backdrop"
      onClick={handleBackdropClick}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="woodland-panel woodland-dialog flex w-full max-w-5xl flex-col overflow-hidden"
        onKeyDown={handleKeyDown}
      >
        <div className="flex min-h-0 flex-1 flex-col p-4 md:p-6">
          <header className="flex items-start justify-between gap-4 border-b border-(--woodland-line) pb-4">
            <div>
              <h2 id={titleId} className="woodland-heading text-3xl md:text-4xl">
                {details.monster.name}
              </h2>
              <p className="woodland-muted mt-1 text-sm">
                {getSharedMonsterHealth(details.monster)} HP · <span className="capitalize">{details.monster.sharedCombat.difficulty}</span>
              </p>
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={handleClose}
              className="woodland-button"
            >
              Close
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto pr-2 pt-5">
            <section aria-labelledby={`${titleId}-roster`}>
              <h3 id={`${titleId}-roster`} className="mb-2 text-xl">Discipline Roster</h3>
              <p className="woodland-muted mb-3 text-sm">Preferred picks · {details.monster.sharedCombat.preferredDisciplines.map(disciplineName).join(', ')}</p>
              <ul className="mb-4 space-y-1 text-sm text-[#ffd59e]">
                {describeDraftRestrictions(details.monster.sharedCombat.draftOverrides).map((text) => <li key={text}>{text}</li>)}
              </ul>
              <div className="space-y-5">
                {details.roster.map(({ discipline, cards }) => (
                  <div key={discipline} className="woodland-surface p-3">
                    <h4 className="text-lg">{discipline}</h4>
                    <div className="overflow-x-auto"><ArenaRuneRow cards={cards} /></div>
                  </div>
                ))}
              </div>
            </section>

            <section aria-labelledby={`${titleId}-loot`} className="border-t border-(--woodland-line) pt-5">
              <h3 id={`${titleId}-loot`} className="mb-3 text-xl">
                Possible Loot
              </h3>
              {details.loot === null ? (
                <p className="woodland-muted text-sm">One reward option from each Discipline you drafted.</p>
              ) : details.loot.length > 0 ? (
                <div className="overflow-x-auto">
                  <ArenaRuneRow cards={details.loot} />
                </div>
              ) : (
                <p className="woodland-muted text-sm">No runes available as loot.</p>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
