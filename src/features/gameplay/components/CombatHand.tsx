import type { Ref } from 'react';
import type { CombatCardDefinition } from '../../../types/sharedCombat';
import { getHandCardRotation } from './Player/handCardLayout';
import { SharedRuneCard } from './SharedRuneCard';
import './CombatHand.css';

export function CombatHand({ cards, label = 'Player hand', listRef, disabled, selectedId, onSelect }: {
  cards: readonly { id: string; card: CombatCardDefinition }[];
  label?: string;
  listRef?: Ref<HTMLUListElement>;
  disabled?: boolean;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
}) {
  return (
    <ul ref={listRef} aria-label={label} className="combat-hand">
      {cards.map(({ id, card }, index) => {
        const isSelected = selectedId === id;
        return (
          <li key={id} data-selected={isSelected || undefined}
            style={{ transform: `rotate(${getHandCardRotation(cards.length, index)}deg)` }}>
            <SharedRuneCard card={card} size="hand" disabled={disabled} isSelected={isSelected}
              onClick={onSelect && (() => onSelect(id))} />
          </li>
        );
      })}
    </ul>
  );
}
