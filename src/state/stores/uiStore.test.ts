import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useUIStore } from './uiStore';

describe('music preference', () => {
  it('defaults to muted and remembers changes made by the settings toggle', async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('window', { localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    } });

    async function loadStore() {
      vi.resetModules();
      return (await import('./uiStore')).useUIStore;
    }

    try {
      const initialStore = await loadStore();
      expect(initialStore.getState().isMusicMuted).toBe(true);

      initialStore.getState().toggleMusicMuted();
      const reloadedStore = await loadStore();
      expect(reloadedStore.getState().isMusicMuted).toBe(false);

      reloadedStore.getState().toggleMusicMuted();
      expect((await loadStore()).getState().isMusicMuted).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});

describe('player speech notifications', () => {
  beforeEach(() => {
    useUIStore.getState().clearPlayerSpeech();
  });

  it('creates a new id for repeated text and ignores a stale clear', () => {
    useUIStore.getState().showPlayerSpeech('I need mana');
    const first = useUIStore.getState().playerSpeech!;
    useUIStore.getState().showPlayerSpeech('I need mana');
    const second = useUIStore.getState().playerSpeech!;

    expect(second).toMatchObject({ message: 'I need mana' });
    expect(second.id).toBeGreaterThan(first.id);

    useUIStore.getState().clearPlayerSpeech(first.id);
    expect(useUIStore.getState().playerSpeech).toEqual(second);

    useUIStore.getState().clearPlayerSpeech(second.id);
    expect(useUIStore.getState().playerSpeech).toBeNull();

    useUIStore.getState().showPlayerSpeech('I need mana');
    expect(useUIStore.getState().playerSpeech?.id).toBeGreaterThan(second.id);
  });
});
