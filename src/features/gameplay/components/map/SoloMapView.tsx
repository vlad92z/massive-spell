import type { ReactElement } from 'react';
import { ClickSoundButton } from '../../../../components/ClickSoundButton';
import { useGameplayActions, useUIActions } from '../../../../hooks/useGameActions';
import { useArcaneDust, useGameplayHealthState, useSoloMapState } from '../../../../hooks/useGameState';
import { RuneZoneButton } from '../../../../components/DeckButton';
import arcaneDustIcon from '../../../../assets/stats/arcane_dust.png';
import { SacrificialAltarModal } from './SacrificialAltarModal';
import { ArtefactEventModal } from './ArtefactEventModal';
import { SoloMapBoard } from './SoloMapBoard';

export function SoloMapView(): ReactElement {
  const map = useSoloMapState();
  const arcaneDust = useArcaneDust();
  const { health, maxHealth } = useGameplayHealthState();
  const { revealMapRoadTarget, travelToMapTarget } = useGameplayActions();
  const { openSettingsOverlay } = useUIActions();
  return (
    <SoloMapBoard map={map} health={health} maxHealth={maxHealth} revealMapRoadTarget={revealMapRoadTarget}
      travelToMapTarget={travelToMapTarget}
      resources={(
          <div className="flex items-center gap-2 text-[#f2c14e]" aria-label={`Arcane Dust: ${arcaneDust.toLocaleString()}`}>
            <img
              src={arcaneDustIcon}
              alt=""
              aria-hidden="true"
              className="h-7 w-7 drop-shadow-[0_0_8px_rgba(251,191,36,0.65)]"
            />
            <span className="text-lg">{arcaneDust.toLocaleString()}</span>
          </div>
      )}
      actions={(
        <>
          <RuneZoneButton zone="deck" />
          <ClickSoundButton
            title="⚙"
            action={openSettingsOverlay}
            className="pixel-game-button flex h-15 w-15 items-center justify-center px-0 pb-2 text-4xl"
          />
        </>
      )}
      overlays={<><SacrificialAltarModal /><ArtefactEventModal /></>}
    />
  );
}
