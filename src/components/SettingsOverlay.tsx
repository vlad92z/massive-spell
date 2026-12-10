import { useEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { ClickSoundButton } from './ClickSoundButton';
import { useMenuSettingsState, useUIActions } from '../hooks/useUIState';
import { useClickSound } from '../hooks/useClickSound';

interface SettingsOverlayProps {
  onQuitRun?: () => void;
}

export function SettingsOverlay({ onQuitRun }: SettingsOverlayProps) {
  const { soundVolume, isMusicMuted } = useMenuSettingsState();
  const { closeSettingsOverlay, setSoundVolume, toggleMusicMuted } = useUIActions();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const volumeInputRef = useRef<HTMLInputElement>(null);
  const playClickSound = useClickSound();
  const volume = Math.round(soundVolume * 100);

  useEffect(() => {
    const opener = document.activeElement;
    const frame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());

    return () => {
      window.cancelAnimationFrame(frame);
      if (opener instanceof HTMLElement && opener.isConnected) {
        window.requestAnimationFrame(() => opener.focus());
      }
    };
  }, []);

  function close() {
    playClickSound();
    closeSettingsOverlay();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    event.stopPropagation();

    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }

    if (event.target === volumeInputRef.current && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      const step = event.key === 'ArrowRight' ? 5 : -5;
      setSoundVolume(Math.min(100, Math.max(0, volume + step)) / 100);
      return;
    }

    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button, input'));
    const index = controls.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      controls[(index + step + controls.length) % controls.length]?.focus();
      playClickSound();
    } else if (event.key === 'Tab') {
      if (event.shiftKey && index === 0) {
        event.preventDefault();
        controls.at(-1)?.focus();
      } else if (!event.shiftKey && index === controls.length - 1) {
        event.preventDefault();
        controls[0]?.focus();
      }
    }
  }

  return (
    <div className="woodland-dialog-backdrop" onClick={(event) => {
      if (event.target === event.currentTarget) close();
    }}>
      <div role="dialog" aria-modal="true" aria-labelledby="settings-title"
        className="woodland-panel woodland-dialog w-115 max-w-full space-y-5 overflow-y-auto p-5 sm:p-7"
        onKeyDown={handleKeyDown}>
        <header className="flex items-center justify-between gap-4 border-b border-(--woodland-line) pb-4">
          <h2 id="settings-title" className="woodland-heading text-3xl">Settings</h2>
          <button ref={closeButtonRef} type="button" className="woodland-button"
            aria-label="Close settings" onClick={close}>Close</button>
        </header>

        <div className="woodland-surface space-y-2 p-4">
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="settings-volume">Sound volume</label>
            <output htmlFor="settings-volume" className="woodland-muted text-sm tabular-nums">{volume}%</output>
          </div>
          <input ref={volumeInputRef} id="settings-volume" type="range" min={0} max={100} step={1}
            value={volume} onChange={(event) => setSoundVolume(event.currentTarget.valueAsNumber / 100)}
            className="block h-7 w-full rounded accent-(--woodland-blue)" />
        </div>

        <div className="woodland-surface flex items-center justify-between gap-4 p-4">
          <span id="settings-music">Music</span>
          <button type="button" className="woodland-button min-w-18" aria-labelledby="settings-music"
            aria-pressed={!isMusicMuted} onClick={() => {
              playClickSound();
              toggleMusicMuted();
            }}>
            {isMusicMuted ? 'Off' : 'On'}
          </button>
        </div>

        {onQuitRun && (
          <ClickSoundButton title="Quit Run" className="woodland-button" action={() => {
            onQuitRun();
            closeSettingsOverlay();
          }} />
        )}
      </div>
    </div>
  );
}
