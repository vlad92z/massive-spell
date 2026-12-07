/**
 * EndTurnButton - advances the redesigned combat turn cycle.
 */

import { EndTurnControl } from './EndTurnControl';
import { useGameplayActions } from '../../../hooks/useGameActions';
import { useCombatEnemyState, useGameplayStatusState, usePendingRuneTargetState } from '../../../hooks/useGameState';

interface EndTurnButtonProps {
  className?: string;
}

export function EndTurnButton({ className = '' }: EndTurnButtonProps) {
  const { endCombatTurn } = useGameplayActions();
  const { combatPhase } = useCombatEnemyState();
  const { isDefeat, deckDraftState } = useGameplayStatusState();
  const pendingTarget = usePendingRuneTargetState();
  const isEnabled = combatPhase === 'player-turn' && !isDefeat && !deckDraftState && !pendingTarget;

  return <EndTurnControl className={className} disabled={!isEnabled} onClick={endCombatTurn} />;
}
