import { useShallow } from 'zustand/react/shallow';
import { useUIStore } from '../state/stores/uiStore';

export function useUIActions() {
  return useUIStore(
    useShallow((state) => ({
      markMusicSessionStarted: state.markMusicSessionStarted,
      setMusicMuted: state.setMusicMuted,
      setSoundVolume: state.setSoundVolume,
      openRuneZoneOverlay: state.openRuneZoneOverlay,
      closeRuneZoneOverlay: state.closeRuneZoneOverlay,
      toggleMusicMuted: state.toggleMusicMuted,
      openSettingsOverlay: state.openSettingsOverlay,
      closeSettingsOverlay: state.closeSettingsOverlay,
    })),
  );
}

export function useSoundVolume() {
  return useUIStore((state) => state.soundVolume);
}

export function useShowSettingsOverlay() {
  return useUIStore((state) => state.showSettingsOverlay);
}

export function useAppAudioState() {
  return useUIStore(
    useShallow((state) => ({
      isMusicMuted: state.isMusicMuted,
      soundVolume: state.soundVolume,
      hasMusicSessionStarted: state.hasMusicSessionStarted,
    })),
  );
}

export function useMenuSettingsState() {
  return useUIStore(
    useShallow((state) => ({
      showSettingsOverlay: state.showSettingsOverlay,
      soundVolume: state.soundVolume,
      isMusicMuted: state.isMusicMuted,
    })),
  );
}
