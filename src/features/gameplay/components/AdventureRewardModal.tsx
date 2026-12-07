import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import type { CharacterRoster, CombatCardDefinition } from '../../../types/sharedCombat';
import type { RewardSelection } from '../../../utils/adventureSession';
import { CardView } from './Player/CardView';
import { disciplineName } from '../../../utils/draftDescriptions';
import { describeSharedCombatCard } from '../../../utils/sharedCombatCardDescriptions';
import { SHARED_COMBAT_CATALOG, STARTER_CARD_MEDIA } from '../../../utils/sharedCombatCatalog';

const sharedCards: Readonly<Record<string, CombatCardDefinition>> = SHARED_COMBAT_CATALOG.cards;

export function AdventureRewardModal({ offers, roster, selection, onOffer, onReplacement, onSkip, onSwap, children }: {
  offers: readonly string[];
  roster: CharacterRoster;
  selection: RewardSelection;
  onOffer: (id: string) => void;
  onReplacement: (id: string) => void;
  children?: ReactNode;
  onSkip: () => void;
  onSwap: () => void;
}) {
  const { offerId, replacementId } = selection;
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
    <div className="pixel-modal-backdrop fixed inset-0 z-90 flex items-center justify-center p-2 sm:p-8">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="adventure-reward-title" onKeyDown={trapTab}
        className="pixel-modal max-h-full w-full max-w-6xl overflow-auto p-2">
        <div className="pixel-modal__inner p-6">
          <h2 id="adventure-reward-title" className="pixel-section-title text-2xl">Victory Rewards</h2>
          <p className="mt-2 text-[#fff8d8]">Choose an upgrade, then swap out a card from the same Discipline.</p>
          <div aria-label="Reward offers" className="mt-5 flex flex-wrap gap-5">
            {offers.map((id) => {
              const card = sharedCards[id];
              const art = STARTER_CARD_MEDIA[id as keyof typeof STARTER_CARD_MEDIA];
              return <CardView key={id} title={card.name} description={describeSharedCombatCard(card)} imageSrc={art.cardImageSrc}
                runeTypes={[...art.runeTypes]} size="compact" isSelected={offerId === id} onClick={() => onOffer(id)} />;
            })}
          </div>
          {offer && (
            <div ref={replacementRef} className="mt-5">
              <h3 className="font-pixel text-[#fff8d8]">Replace a {disciplineName(offer.disciplineId)} card</h3>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                {replacements.map(({ id, definitionId }, index) => (
                  <button key={id} type="button" aria-pressed={replacementId === id} onClick={() => onReplacement(id)}
                    className="pixel-button pixel-button--utility px-2 py-2" data-active={replacementId === id || undefined}>
                    {index + 1}. {sharedCards[definitionId].name}
                  </button>
                ))}
              </div>
            </div>
          )}
          {children}
          <div className="mt-6 flex justify-end gap-3">
            <button type="button" className="pixel-button pixel-button--utility" onClick={onSkip}>Skip Reward</button>
            <button type="button" className="pixel-button pixel-button--primary disabled:opacity-50" disabled={!offerId || !replacementId}
              onClick={onSwap}>Confirm Swap</button>
          </div>
        </div>
      </div>
    </div>
  );
}

