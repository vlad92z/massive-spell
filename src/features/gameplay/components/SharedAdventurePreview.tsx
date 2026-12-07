import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { MapTravelTarget } from '../../../types/game';
import type { SharedMatch } from '../../../types/sharedCombat';
import {
  createSharedAdventure, finishAdventureEncounter, finishAdventureReward, revealAdventureRoad, travelInSharedAdventure,
} from '../../../utils/sharedAdventure';
import { CombatPreviewDraft } from './CombatPreviewDraft';
import { AdventureRewardModal } from './DeckDraftingModal';
import { SoloMapBoard } from './map/SoloMapView';

export function SharedAdventurePreview() {
  const [run, setRun] = useState(createSharedAdventure);
  const encounter = run.map.activeEncounter;
  const mapRef = useRef<HTMLDivElement>(null);
  const previousPhase = useRef(run.phase);

  const reveal = useCallback((target: Extract<MapTravelTarget, { kind: 'road' }>) => {
    const discovery = revealAdventureRoad(run, target);
    if (!discovery) return null;
    setRun(discovery.run);
    return discovery.arrivalTarget;
  }, [run]);

  const travel = useCallback((target: MapTravelTarget) => {
    setRun((current) => travelInSharedAdventure(current, target));
  }, []);

  const onMatchEnded = useCallback((match: SharedMatch) => {
    if (!encounter) return;
    const finished = finishAdventureEncounter(run, encounter.id, match);
    setRun((current) => current === run ? finished : current);
  }, [encounter, run]);

  useEffect(() => {
    const restoreMapFocus = run.phase === 'map' && previousPhase.current === 'reward';
    previousPhase.current = run.phase;
    if (restoreMapFocus) mapRef.current?.querySelector<HTMLElement>('[data-map-current="true"]')?.focus();
  }, [run.phase]);

  if (run.phase === 'encounter' && encounter) return <CombatPreviewDraft key={encounter.id}
    initialEncounter={encounter.monsterId} roster={run.roster} onMatchEnded={onMatchEnded} seed={42 + run.wins} />;

  if (run.phase === 'victory' || run.phase === 'defeat') return (
    <main className="grid h-full place-items-center text-[#fff8d8]">
      <section className="pixel-panel space-y-5 p-10 text-center">
        <h1 className="pixel-section-title text-3xl">{run.phase === 'victory' ? 'Adventure Victory' : 'Adventure Defeat'}</h1>
        <p>{run.wins} encounters won</p>
        <div className="flex gap-3">
          <button type="button" className="pixel-button pixel-button--primary" onClick={() => setRun(createSharedAdventure())}>New Run</button>
          <Link to="/solo" replace className="pixel-button pixel-button--utility">Back to Adventure</Link>
        </div>
      </section>
    </main>
  );

  const reward = run.phase === 'reward';
  return (
    <div className="relative h-full">
      <div ref={mapRef} inert={reward} className="h-full">
        <SoloMapBoard map={run.map} health={run.roster.maxHealth} maxHealth={run.roster.maxHealth}
          revealMapRoadTarget={reveal} travelToMapTarget={travel}
          resources={<p className="text-xs text-[#f2c14e]">Wins · {run.wins}</p>}
          actions={<Link to="/solo" replace className="pixel-button pixel-button--utility pixel-button--compact w-auto">Back to Adventure</Link>}
        />
      </div>
      {reward && <AdventureRewardModal roster={run.roster} offers={run.offers}
        onSkip={() => setRun((current) => finishAdventureReward(current))}
        onSwap={(offerId, replacementId) => setRun((current) => finishAdventureReward(current, { offerId, replacementId }))}
      />}
    </div>
  );
}
