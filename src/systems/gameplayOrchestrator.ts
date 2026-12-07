/**
 * Gameplay orchestrator - cross-store coordination for gameplay flows.
 */

import { clearSoloState } from '../utils/legacySoloPersistence';
import { useArtefactStore } from '../state/stores/artefactStore';

let navigationCallback: (() => void) | null = null;

export function setNavigationCallback(callback: (() => void) | null): void {
  navigationCallback = callback;
}

export function navigateToSoloRun(): void {
  navigationCallback?.();
}

export function getSelectedArtefactIds(): ReturnType<typeof useArtefactStore.getState>['selectedArtefactIds'] {
  return useArtefactStore.getState().selectedArtefactIds;
}

export function clearPersistedSoloRun(): void {
  clearSoloState();
}
