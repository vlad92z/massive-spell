/**
 * Zustand selector hooks for gameplay, artefact, selection, and UI state.
 */

import { useShallow } from 'zustand/react/shallow';
import { useArtefactStore } from '../state/stores/artefactStore';
import { useBoardStore } from '../state/stores/boardStore';
import { useCombatStore } from '../state/stores/combatStore';
import { useMapStore } from '../state/stores/mapStore';
import { useRunStore } from '../state/stores/runStore';
import { useUIStore } from '../state/stores/uiStore';

export function useGameStarted() {
  return useRunStore((state) => state.gameStarted);
}

export function useSoloPhase() {
  return useRunStore((state) => state.soloPhase);
}

export function useSoloMapState() {
  return useMapStore((state) => state.soloMap);
}

export function useGameIndex() {
  return useRunStore((state) => state.gameIndex);
}

export function useArcaneDust() {
  return useRunStore((state) => state.arcaneDust);
}

export function useSelectedArtefactIds() {
  return useArtefactStore((state) => state.selectedArtefactIds);
}

export function useActiveArtefactIds() {
  return useRunStore((state) => state.activeArtefacts);
}

export function useActiveElement() {
  return useUIStore((state) => state.activeElement);
}

export function useArtefactInventoryState() {
  return useArtefactStore(
    useShallow((state) => ({
      selectedArtefactIds: state.selectedArtefactIds,
      ownedArtefactIds: state.ownedArtefactIds,
    })),
  );
}

export function useSoloStartArtefactState() {
  return useArtefactStore(
    useShallow((state) => ({
      selectedArtefactIds: state.selectedArtefactIds,
    })),
  );
}

export function useUIOverlayState() {
  return useUIStore(
    useShallow((state) => ({
      showSettingsOverlay: state.showSettingsOverlay,
      activeRuneZoneOverlay: state.activeRuneZoneOverlay,
    })),
  );
}

export function usePlayerSpeech() {
  return useUIStore((state) => state.playerSpeech);
}

export function useCombatEnemyState() {
  return useCombatStore(
    useShallow((state) => ({
      enemy: state.enemy,
      combatPhase: state.combatPhase,
    })),
  );
}

export function useCombatZoneState() {
  return useCombatStore(
    useShallow((state) => ({
      hand: state.hand,
      discardPile: state.discardPile,
      playerDestroyedRunes: state.playerDestroyedRunes,
      enemyDestroyedRunes: state.enemyDestroyedRunes,
      selectedHandRuneId: state.selectedHandRuneId,
    })),
  );
}

export function useGameplayWallState() {
  const wall = useBoardStore((state) => state.player.wall);

  return { wall };
}

export function useEnemySpellBoardState() {
  return useCombatStore(
    useShallow((state) => ({
      wall: state.enemyBoard,
    })),
  );
}

export function usePendingRuneTargetState() {
  return useCombatStore((state) => state.pendingCombatResolution?.target ?? null);
}

export function useGameplayDeckState() {
  const deck = useBoardStore((state) => state.player.deck);
  const fullDeck = useRunStore((state) => state.fullDeck);
  const isDrafting = useRunStore((state) => state.deckDraftState !== null);

  return { deck, fullDeck, isDrafting };
}

export function useGameplayHealthState() {
  return useBoardStore(
    useShallow((state) => ({
      health: state.player.health,
      maxHealth: state.player.maxHealth,
      mana: state.player.mana,
      maxMana: state.player.maxMana,
    })),
  );
}

export function useGameplayStatusState() {
  return useRunStore(
    useShallow((state) => ({
      isDefeat: state.isDefeat,
      isVictory: state.isVictory,
      deckDraftState: state.deckDraftState,
    })),
  );
}

export function useRuneSoundSignals() {
  return useRunStore((state) => state.runeSoundSignals);
}

export function useSpellAnimationEvent() {
  return useRunStore((state) => state.spellAnimationEvent);
}

export function useEnemyAttackSoundSignal() {
  return useRunStore((state) => state.enemyAttackSoundSignal);
}

export function useShieldSoundSignal() {
  return useRunStore((state) => state.shieldSoundSignal);
}

export function useGameplaySummaryState() {
  return useRunStore(
    useShallow((state) => ({
      gameIndex: state.gameIndex,
    })),
  );
}

export { useSoundVolume, useShowSettingsOverlay, useAppAudioState, useMenuSettingsState } from './useUIState';
