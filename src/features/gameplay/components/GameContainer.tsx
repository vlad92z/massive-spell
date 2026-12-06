/**
 * GameContainer - shared logic and layout shell for the solo board
 */

import { useEffect, useMemo, useRef } from 'react';
import { RuneZoneOverlay } from './DeckOverlay';
import { SettingsOverlay } from '../../../components/SettingsOverlay';
import { useGameplayActions } from '../../../hooks/useGameActions';
import {
  useEnemyAttackSoundSignal,
  useRuneSoundSignals,
  useShieldSoundSignal,
  useSoloPhase,
  useUIOverlayState,
} from '../../../hooks/useGameState';
import { useEnemyAttackSound } from '../../../hooks/useEnemyAttackSound';
import { useRuneSound } from '../../../hooks/useRuneSound';
import { useShieldSound } from '../../../hooks/useShieldSound';
import type { RuneSoundSignals } from '../../../types/game';
import { SoloGameView } from './SoloGameBoard';
import { AdventureShell } from './AdventureShell';
import { SoloMapView } from './map/SoloMapView';

export function GameContainer() {
  const { returnToStartScreen } = useGameplayActions();
  const { showSettingsOverlay, activeRuneZoneOverlay } = useUIOverlayState();
  const soloPhase = useSoloPhase();
  const runeSoundSignals = useRuneSoundSignals();
  const enemyAttackSoundSignal = useEnemyAttackSoundSignal();
  const shieldSoundSignal = useShieldSoundSignal();
  const playRuneSound = useRuneSound();
  const playEnemyAttackSound = useEnemyAttackSound();
  const playShieldSound = useShieldSound();
  const previousRuneSoundSignalsRef = useRef<RuneSoundSignals>(runeSoundSignals);
  const previousEnemyAttackSoundSignalRef = useRef(enemyAttackSoundSignal);
  const previousShieldSoundSignalRef = useRef(shieldSoundSignal);
  const hiddenWallSlots = useMemo(() => new Set<string>(), []);

  useEffect(() => {
    Object.entries(runeSoundSignals).forEach(([soundUrl, signal]) => {
      const signalDelta = signal - (previousRuneSoundSignalsRef.current[soundUrl] ?? 0);
      for (let index = 0; index < signalDelta; index += 1) {
        playRuneSound(soundUrl);
      }
    });

    previousRuneSoundSignalsRef.current = runeSoundSignals;
  }, [playRuneSound, runeSoundSignals]);

  useEffect(() => {
    if (enemyAttackSoundSignal <= previousEnemyAttackSoundSignalRef.current) {
      previousEnemyAttackSoundSignalRef.current = enemyAttackSoundSignal;
      return;
    }

    playEnemyAttackSound();
    previousEnemyAttackSoundSignalRef.current = enemyAttackSoundSignal;
  }, [enemyAttackSoundSignal, playEnemyAttackSound]);

  useEffect(() => {
    if (shieldSoundSignal <= previousShieldSoundSignalRef.current) {
      previousShieldSoundSignalRef.current = shieldSoundSignal;
      return;
    }

    playShieldSound();
    previousShieldSoundSignalRef.current = shieldSoundSignal;
  }, [playShieldSound, shieldSoundSignal]);

  return (
    <AdventureShell
      overlays={(
        <>
          {activeRuneZoneOverlay && <RuneZoneOverlay zone={activeRuneZoneOverlay} />}
          {showSettingsOverlay && <SettingsOverlay onQuitRun={returnToStartScreen} />}
        </>
      )}
    >
      {soloPhase === 'map' ? <SoloMapView /> : <SoloGameView hiddenWallSlots={hiddenWallSlots} />}
    </AdventureShell>
  );
}
