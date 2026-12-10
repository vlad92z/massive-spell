/**
 * UI Store - Overlay states and persistent UI preferences
 * Handles: overlay visibility, modal management, UI interactions
 */

import { create } from 'zustand';
import type { ActiveElement } from '../../features/gameplay/components/keyboardNavigation';

export type RuneZoneOverlay = 'draw' | 'discard' | 'destroyed' | 'deck';

export interface PlayerSpeech {
  id: number;
  message: string;
}

interface UIStore {
  // Overlay visibility states
  showRulesOverlay: boolean;
  activeRuneZoneOverlay: RuneZoneOverlay | null;
  showSettingsOverlay: boolean;
  soundVolume: number;
  isMusicMuted: boolean;
  hasMusicSessionStarted: boolean;
  activeElement: ActiveElement | null;
  playerSpeech: PlayerSpeech | null;
  playerSpeechSequence: number;
  
  // Actions to toggle overlays
  toggleRulesOverlay: () => void;
  openRuneZoneOverlay: (zone: RuneZoneOverlay) => void;
  closeRuneZoneOverlay: () => void;
  openSettingsOverlay: () => void;
  closeSettingsOverlay: () => void;
  closeAllOverlays: () => void;
  setSoundVolume: (volume: number) => void;
  setMusicMuted: (muted: boolean) => void;
  toggleMusicMuted: () => void;
  markMusicSessionStarted: () => void;
  setActiveElement: (next: ActiveElement | null | ((current: ActiveElement | null) => ActiveElement | null)) => void;
  showPlayerSpeech: (message: string) => void;
  clearPlayerSpeech: (id?: number) => void;
}

const getInitialVolume = (): number => {
  if (typeof window === 'undefined') {
    return 0.65;
  }
  const stored = Number.parseFloat(window.localStorage.getItem('soundVolume') ?? '');
  const normalized = Number.isFinite(stored) ? Math.min(Math.max(stored, 0), 1) : 0.65;
  return normalized;
};

const getInitialMusicMuted = (): boolean => {
  if (typeof window === 'undefined') {
    return true;
  }
  return window.localStorage.getItem('musicMuted') !== 'false';
};

export const useUIStore = create<UIStore>((set, get) => ({
  // Initial state
  showRulesOverlay: false,
  activeRuneZoneOverlay: null,
  showSettingsOverlay: false,
  soundVolume: getInitialVolume(),
  isMusicMuted: getInitialMusicMuted(),
  hasMusicSessionStarted: false,
  activeElement: null,
  playerSpeech: null,
  playerSpeechSequence: 0,
  
  // Actions
  toggleRulesOverlay: () => {
    set((state) => ({ showRulesOverlay: !state.showRulesOverlay }));
  },
  
  openRuneZoneOverlay: (zone) => {
    set({ activeRuneZoneOverlay: zone });
  },

  closeRuneZoneOverlay: () => {
    set({ activeRuneZoneOverlay: null });
  },

  openSettingsOverlay: () => {
    set({ showSettingsOverlay: true });
  },

  closeSettingsOverlay: () => {
    set({ showSettingsOverlay: false });
  },
  
  closeAllOverlays: () => {
    set({
      showRulesOverlay: false,
      activeRuneZoneOverlay: null,
      showSettingsOverlay: false,
    });
  },

  setSoundVolume: (volume: number) => {
    const clamped = Math.min(Math.max(volume, 0), 1);
    set({ soundVolume: clamped });
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('soundVolume', clamped.toString());
    }
  },

  setMusicMuted: (muted: boolean) => {
    set({ isMusicMuted: muted });
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('musicMuted', muted ? 'true' : 'false');
    }
  },

  toggleMusicMuted: () => {
    const { isMusicMuted, setMusicMuted } = get();
    setMusicMuted(!isMusicMuted);
  },

  markMusicSessionStarted: () => {
    set({ hasMusicSessionStarted: true });
  },

  setActiveElement: (next) => {
    set((state) => ({
      activeElement: typeof next === 'function' ? next(state.activeElement) : next,
    }));
  },

  showPlayerSpeech: (message) => {
    set((state) => ({
      playerSpeechSequence: state.playerSpeechSequence + 1,
      playerSpeech: {
        id: state.playerSpeechSequence + 1,
        message,
      },
    }));
  },

  clearPlayerSpeech: (id) => {
    set((state) => (
      id === undefined || state.playerSpeech?.id === id
        ? { playerSpeech: null }
        : state
    ));
  },
}));
