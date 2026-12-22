import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import type { CharacterRoster, CombatCatalog } from '../../../types/sharedCombat';
import type { RewardSelection } from '../../../utils/adventureSession';
import { disciplineName } from '../../../utils/draftDescriptions';
import { LINE_CONTROL_CATALOG, SHARED_COMBAT_CATALOG } from '../../../utils/sharedCombatCatalog';
import { SharedRuneCard } from './SharedRuneCard';

export function AdventureRewardModal({ offers, roster, selection, onOffer, onReplacement, onSkip, onSwap, children, legacy }: {
  offers: readonly string[];
  legacy?: boolean;
  roster: CharacterRoster;
  selection: RewardSelection;
  onOffer: (id: string) => void;
  onReplacement: (id: string) => void;
  children?: ReactNode;
  onSkip: () => void;
  onSwap: () => void;
}) {
  const { offerId, replacementId } = selection;
  const sharedCards: CombatCatalog['cards'] = (legacy ? SHARED_COMBAT_CATALOG : LINE_CONTROL_CATALOG).cards;
  const dialogRef = useRef<HTMLDivElement>(null);
  const replacementRef = useRef<HTMLDivElement>(null);
  const offer = offerId ? sharedCards[offerId] : null;
  const replacements = offer ? roster.disciplines.find(({ disciplineId }) => disciplineId === offer.disciplineId)?.cards ?? [] : [];

  useEffect(() => {
    dialogRef.current?.querySelector('button')?.focus();
  }, []);

  useEffect(() => {
    if (offerId) {
      const target = replacementRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
        ?? replacementRef.current?.querySelector('button');
      target?.focus();
    }
  }, [offerId]);

  function trapTab(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return;
    const buttons = event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), summary, [tabindex="0"]');
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  return (
    <div className="woodland-dialog-backdrop">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="adventure-reward-title" onKeyDown={trapTab}
        className="woodland-panel woodland-dialog w-full max-w-6xl overflow-auto p-4 sm:p-6">
        <div>
          <h2 id="adventure-reward-title" className="woodland-heading text-3xl">Victory Rewards</h2>
          <p className="woodland-muted mt-2">Choose an upgrade, then swap out a rune from the same Discipline.</p>
          <div aria-label="Reward offers" className="mt-5 flex flex-wrap gap-5">
            {offers.map((id) => (
              <SharedRuneCard powerOnly={!legacy} key={id} card={sharedCards[id]} size="compact" isSelected={offerId === id} onClick={() => onOffer(id)} />
            ))}
          </div>
          {offer && (
            <div ref={replacementRef} className="mt-5">
              <h3 className="text-xl">Replace a {disciplineName(offer.disciplineId)} rune</h3>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                {replacements.map(({ id, definitionId }, index) => (
                  <button key={id} type="button" aria-pressed={replacementId === id} onClick={() => onReplacement(id)}
                    className="woodland-button" data-active={replacementId === id || undefined}>
                    {index + 1}. {sharedCards[definitionId].name}
                  </button>
                ))}
              </div>
            </div>
          )}
          {children}
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button type="button" className="woodland-button" onClick={onSkip}>Skip Reward</button>
            <button type="button" className="woodland-button woodland-button--primary" disabled={!offerId || !replacementId}
              onClick={onSwap}>Confirm Swap</button>
          </div>
        </div>
      </div>
    </div>
  );
}

