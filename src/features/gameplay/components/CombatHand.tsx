import type { Ref } from 'react';
import type { CombatCardDefinition } from '../../../types/sharedCombat';
import { getHandCardRotation } from './Player/handCardLayout';
import { SharedRuneCard } from './SharedRuneCard';
import './CombatHand.css';

export function CombatHand({ cards, faceDown, label = 'Player hand', listRef, disabled, selectedId, onSelect }: {
  label?: string;
  listRef?: Ref<HTMLUListElement>;
  disabled?: boolean;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
} & (
  | { faceDown: true; cards: readonly { id: string; card?: never }[] }
  | { faceDown?: false; cards: readonly { id: string; card: CombatCardDefinition }[] }
)) {
  return (
    <ul ref={listRef} aria-label={label} className="combat-hand" data-face-down={faceDown || undefined}>
      {cards.map(({ id, card }, index) => {
        const isSelected = selectedId === id;
        return (
          <li key={id} data-selected={isSelected || undefined}
            style={{ transform: `rotate(${getHandCardRotation(cards.length, index)}deg)` }}>
            {faceDown ? <div className="shared-rune-card shared-rune-card--hand shared-rune-card--back" />
              : card && <SharedRuneCard card={card} size="hand" disabled={disabled} isSelected={isSelected}
                onClick={onSelect && (() => onSelect(id))} />}
          </li>
        );
      })}
    </ul>
  );
}
