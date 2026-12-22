import type { PointerEvent, ReactNode, Ref } from 'react';
import type { CombatCardDefinition } from '../../../types/sharedCombat';
import { getHandCardRotation } from './Player/handCardLayout';
import { SharedRuneCard } from './SharedRuneCard';
import './CombatHand.css';

export function CombatHand({ cards, faceDown, label = 'Player hand', listRef, disabled, selectedId, onSelect, onCardPointerDown, returnDelays, renderCard, powerOnly }: {
  label?: string;
  powerOnly?: boolean;
  listRef?: Ref<HTMLUListElement>;
  disabled?: boolean;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  onCardPointerDown?: (id: string, event: PointerEvent<HTMLButtonElement>) => void;
  returnDelays?: ReadonlyMap<string, number>;
} & (
  | { faceDown: true; cards: readonly { id: string; card?: never }[]; renderCard?: never }
  | { faceDown?: false; cards: readonly { id: string; card: CombatCardDefinition }[]; renderCard?: never }
  | { faceDown?: false; cards: readonly { id: string; card?: never }[]; renderCard: (id: string, index: number) => ReactNode }
)) {
  return (
    <ul ref={listRef} aria-label={label} className="combat-hand" data-face-down={faceDown || undefined}
      onDragStart={onCardPointerDown && ((event) => event.preventDefault())}>
      {cards.map(({ id, card }, index) => {
        const isSelected = selectedId === id;
        const returnDelay = returnDelays?.get(id);
        return (
          <li key={id} data-selected={isSelected || undefined}
            data-rune-return={returnDelay === undefined ? undefined : 'in'}
            style={{ transform: `rotate(${getHandCardRotation(cards.length, index)}deg)`,
              animationDelay: returnDelay === undefined ? undefined : `${returnDelay}ms` }}>
            {faceDown ? <div className="shared-rune-card shared-rune-card--hand shared-rune-card--back" />
              : renderCard ? renderCard(id, index)
              : card && <SharedRuneCard powerOnly={powerOnly} card={card} size="hand" disabled={disabled} isSelected={isSelected}
                onClick={onSelect && (() => onSelect(id))}
                onPointerDown={onCardPointerDown && ((event) => onCardPointerDown(id, event))} />}
          </li>
        );
      })}
    </ul>
  );
}
