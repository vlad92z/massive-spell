/** DeckDraftingModal - post-victory single-rune reward overlay for Solo mode. */

import type { DeckDraftOffer, DeckDraftState } from '../../../types/game';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { CharacterRoster, CombatCardDefinition } from '../../../types/sharedCombat';
import { useGameplayActions, useUIActions } from '../../../hooks/useGameActions';
import { useClickSound } from '../../../hooks/useClickSound';
import { getRuneEffectDescription } from '../../../utils/runeEffects';
import { CardView } from './Player/CardView';
import { disciplineName } from '../../../utils/draftDescriptions';
import { describeSharedCombatCard } from '../../../utils/sharedCombatCardDescriptions';
import { SHARED_COMBAT_CATALOG, STARTER_CARD_MEDIA } from '../../../utils/sharedCombatCatalog';
import arcaneDustIcon from '../../../assets/stats/arcane_dust.png';

const sharedCards: Readonly<Record<string, CombatCardDefinition>> = SHARED_COMBAT_CATALOG.cards;

export function AdventureRewardModal({ offers, roster, onSkip, onSwap }: {
  offers: readonly string[];
  roster: CharacterRoster;
  onSkip: () => void;
  onSwap: (offerId: string, replacementId: string) => void;
}) {
  const [offerId, setOfferId] = useState<string | null>(null);
  const [replacementId, setReplacementId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const replacementRef = useRef<HTMLDivElement>(null);
  const offer = offerId ? sharedCards[offerId] : null;
  const replacements = offer ? roster.disciplines.find(({ disciplineId }) => disciplineId === offer.disciplineId)?.cards ?? [] : [];

  useEffect(() => {
    dialogRef.current?.querySelector('button')?.focus();
  }, []);

  useEffect(() => {
    if (offerId) replacementRef.current?.querySelector('button')?.focus();
  }, [offerId]);

  function trapTab(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return;
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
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
    <div className="pixel-modal-backdrop absolute inset-0 z-90 flex items-center justify-center p-8">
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
                runeTypes={[...art.runeTypes]} size="compact" isSelected={offerId === id} onClick={() => {
                  setOfferId(id);
                  if (id !== offerId) setReplacementId(null);
                }} />;
            })}
          </div>
          {offer && (
            <div ref={replacementRef} className="mt-5">
              <h3 className="font-pixel text-[#fff8d8]">Replace a {disciplineName(offer.disciplineId)} card</h3>
              <div className="mt-2 grid grid-cols-5 gap-2">
                {replacements.map(({ id, definitionId }, index) => (
                  <button key={id} type="button" aria-pressed={replacementId === id} onClick={() => setReplacementId(id)}
                    className="pixel-button pixel-button--utility px-2 py-2" data-active={replacementId === id || undefined}>
                    {index + 1}. {sharedCards[definitionId].name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="mt-6 flex justify-end gap-3">
            <button type="button" className="pixel-button pixel-button--utility" onClick={onSkip}>Skip Reward</button>
            <button type="button" className="pixel-button pixel-button--primary disabled:opacity-50" disabled={!offerId || !replacementId}
              onClick={() => { if (offerId && replacementId) onSwap(offerId, replacementId); }}>Confirm Swap</button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface DeckDraftingModalProps {
  draftState: DeckDraftState;
}

export function DeckDraftingModal({ draftState }: DeckDraftingModalProps) {
  const { selectDeckDraftOffer, returnToMapAfterReward } = useGameplayActions();
  const { openRuneZoneOverlay } = useUIActions();
  const playClickSound = useClickSound();
  const selectedOffer = draftState.selectedOffer;

  const handleSelectOffer = (offer: DeckDraftOffer) => {
    playClickSound();
    selectDeckDraftOffer(offer.id);
  };

  return (
    <div className="pixel-modal-backdrop absolute inset-0 z-90 flex items-center justify-center px-4">
      <div className="pixel-modal w-full max-w-5xl p-2 font-pixel">
        <div className="pixel-modal__inner p-6 md:p-8">
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <h2 className="pixel-section-title text-2xl">Loot</h2>
            <div className="pixel-game-stat px-4 py-3 text-left">
              <div className="flex items-center gap-2">
                <img src={arcaneDustIcon} alt="Arcane Dust" className="h-6 w-6 drop-shadow-[0_0_8px_rgba(251,191,36,0.65)]" />
                <div className="text-lg text-[#f2c14e]">+{draftState.arcaneDustReward.toLocaleString()}</div>
              </div>
              <div className="sr-only">Arcane Dust Received</div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap justify-center gap-6">
            {draftState.offers.map((offer) => {
              const { rune } = offer;
              return (
                <CardView
                  key={offer.id}
                  title={rune.name}
                  imageSrc={rune.cardImageSrc}
                  manaCost={rune.manaCost ?? 2}
                  description={getRuneEffectDescription(rune)}
                  runeTypes={rune.runeTypes}
                  isSelected={selectedOffer?.id === offer.id}
                  onClick={() => handleSelectOffer(offer)}
                />
              );
            })}
          </div>

          <div className="mt-6 flex flex-col gap-2 px-4 py-3 text-sm text-[#fff8d8] sm:flex-row sm:items-center sm:justify-between">
            <button type="button" onClick={() => { playClickSound(); openRuneZoneOverlay('deck'); }} className="pixel-game-button w-full px-4 py-3 text-xs tracking-[0.18em] sm:w-auto">
                View Deck
              </button>
            <div className="flex w-full justify-end gap-2 sm:w-auto">
              <button type="button" onClick={() => { playClickSound(); returnToMapAfterReward(); }} className="pixel-game-button w-full bg-[#e15f4f] px-4 py-3 text-xs tracking-[0.18em] text-[#fff8d8] sm:w-auto">
                Continue
            </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
