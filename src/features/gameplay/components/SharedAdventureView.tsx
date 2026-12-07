import { useCallback, useEffect, useRef, useState } from 'react';
import type { MapTravelTarget } from '../../../types/game';
import type { MatchCommand } from '../../../types/sharedCombat';
import { advanceAdventure, createAdventureSession, discoverAdventureRoad, type AdventureSession } from '../../../utils/adventureSession';
import { trackEvent } from '../../../utils/mixpanel';
import { MONSTER_CATALOG } from '../../../utils/monsterCatalog';
import { createMonsterRoster } from '../../../utils/monsterFactory';
import { SHARED_COMBAT_CATALOG } from '../../../utils/sharedCombatCatalog';
import { saveSoloState, updateLongestSoloRun } from '../../../utils/soloPersistence';
import { AdventureShell } from './AdventureShell';
import { AdventureRewardModal } from './AdventureRewardModal';
import { CombatLog } from './CombatLog';
import { DisciplineDraftView } from './DisciplineDraftView';
import { RulesOverlay } from './RulesOverlay';
import { SharedCombatView } from './SharedCombatView';
import { SoloMapBoard } from './map/SoloMapBoard';

export function SharedAdventureView({ initialSession, onExit }: { initialSession: AdventureSession; onExit: () => void }) {
  const [session, setSession] = useState(initialSession);
  const current = useRef(initialSession);
  const { run, draft, match, reward } = session;
  const encounter = run.map.activeEncounter;
  const mapRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLHeadingElement>(null);
  const previousPhase = useRef<AdventureSession['run']['phase'] | null>(null);
  const rulesButton = useRef<HTMLButtonElement>(null);
  const [showRules, setShowRules] = useState(false);
  const rewardOpen = run.phase === 'reward';

  const commit = useCallback((next: AdventureSession) => {
    const previous = current.current;
    if (next === previous) return next;
    if (next.run.wins > previous.run.wins) updateLongestSoloRun(next.run.wins);
    current.current = next;
    saveSoloState(next);
    setSession(next);

    const battle = next.match;
    if (battle && !previous.match && next.run.phase === 'encounter') {
      trackEvent('New Game', {
        game: next.run.wins + 1,
        enemy: next.run.map.activeEncounter?.monsterId,
        enemyMaxHealth: battle.sides.opponent.maxHealth,
        startingHealth: battle.sides.player.maxHealth,
        disciplines: battle.sides.player.draftedDisciplines,
      });
    }
    if (battle?.result && next.run.phase === 'defeat' && previous.run.phase === 'encounter') {
      trackEvent('Defeat', {
        game: next.run.wins + 1,
        enemy: previous.run.map.activeEncounter?.monsterId,
        enemyMaxHealth: battle.sides.opponent.maxHealth,
        health: battle.sides.player.health,
        cause: battle.result.reason === 'timeout' ? 'round-limit' : 'health-zero',
        disciplines: battle.sides.player.draftedDisciplines,
      });
    }
    return next;
  }, []);

  const act = useCallback((action: Parameters<typeof advanceAdventure>[1]) =>
    commit(advanceAdventure(current.current, action)), [commit]);

  function dispatchCombat(command: MatchCommand) {
    const previous = current.current;
    const next = act({ type: 'combat', command });
    if (command.type === 'draw-card' && next !== previous && next.match) {
      trackEvent('Draw Card', {
        game: next.run.wins + 1,
        enemy: next.run.map.activeEncounter?.monsterId,
        focus: next.match.sides.player.focus,
        discarded: next.match.sides.player.hand.length === previous.match?.sides.player.hand.length,
      });
    }
    return next.match;
  }

  const reveal = useCallback((target: Extract<MapTravelTarget, { kind: 'road' }>) => {
    const discovery = discoverAdventureRoad(current.current, target);
    if (!discovery) return null;
    commit(discovery.session);
    return discovery.arrivalTarget;
  }, [commit]);

  const travel = useCallback((target: MapTravelTarget) => {
    act({ type: 'travel', target });
  }, [act]);

  useEffect(() => {
    const restoreMapFocus = run.phase === 'map' && previousPhase.current !== 'map';
    previousPhase.current = run.phase;
    if (restoreMapFocus) mapRef.current?.querySelector<HTMLElement>('[data-map-current="true"]')?.focus();
    if (run.phase === 'victory' || run.phase === 'defeat') endRef.current?.focus();
  }, [run.phase]);

  function closeRules() {
    setShowRules(false);
    window.requestAnimationFrame(() => rulesButton.current?.focus());
  }

  const actions = (
    <div className={`flex flex-wrap items-center gap-2 ${match ? 'justify-start' : 'justify-end'}`}>
      <button ref={rulesButton} type="button" className="pixel-button pixel-button--utility pixel-button--compact w-auto"
        disabled={!!match?.pendingTarget} onClick={() => setShowRules(true)}>How to Play</button>
      <button type="button" className="pixel-button pixel-button--utility pixel-button--compact w-auto" onClick={onExit}>Back to Adventure</button>
    </div>
  );

  const lastCombatLog = match?.result && (
    <details className="mt-4 text-[#fff8d8]">
      <summary className="cursor-pointer">View last combat log</summary>
      <CombatLog match={match} catalog={SHARED_COMBAT_CATALOG} />
    </details>
  );

  return (
    <>
      <div className="pixel-screen min-h-screen" inert={showRules}>
        {run.phase === 'encounter' && encounter && (
          match ? <SharedCombatView match={match} actions={actions} dispatch={dispatchCombat} />
            : draft && <DisciplineDraftView
              session={{ draft, monster: MONSTER_CATALOG[encounter.monsterId], player: run.roster, opponent: createMonsterRoster(MONSTER_CATALOG[encounter.monsterId]) }}
              actions={actions} onPick={(disciplineId) => act({ type: 'pick', disciplineId })} onStart={() => act({ type: 'start-match' })} />
        )}
        {(run.phase === 'victory' || run.phase === 'defeat') && (
          <main className="grid min-h-screen place-items-center p-4 text-[#fff8d8]">
            <section className="pixel-panel max-w-xl space-y-5 p-5 text-center sm:p-10">
              <h1 ref={endRef} tabIndex={-1} className="pixel-section-title text-3xl">{run.phase === 'victory' ? 'Adventure Victory' : 'Adventure Defeat'}</h1>
              <p>{run.wins} encounters won</p>
              {match?.result?.reason === 'timeout' && <p>Round limit reached.</p>}
              {lastCombatLog}
              <div className="flex gap-3">
                <button type="button" className="pixel-button pixel-button--primary" onClick={() => commit(createAdventureSession())}>New Run</button>
                <button type="button" className="pixel-button pixel-button--utility" onClick={onExit}>Back to Adventure</button>
              </div>
            </section>
          </main>
        )}
        {(run.phase === 'map' || rewardOpen) && (
          <AdventureShell overlays={rewardOpen && <AdventureRewardModal roster={run.roster} offers={run.offers} selection={reward}
            onOffer={(id) => act({ type: 'offer', id })}
            onReplacement={(id) => act({ type: 'replacement', id })}
            onSwap={() => act({ type: 'confirm-reward' })}
            onSkip={() => act({ type: 'skip-reward' })}>
            {lastCombatLog}
          </AdventureRewardModal>}>
            <div ref={mapRef} inert={rewardOpen} className="h-full">
              <SoloMapBoard map={run.map} health={run.roster.maxHealth} maxHealth={run.roster.maxHealth}
                revealMapRoadTarget={reveal} travelToMapTarget={travel}
                resources={<p className="text-xs text-[#f2c14e]">Wins · {run.wins}</p>}
                actions={actions}
              />
            </div>
          </AdventureShell>
        )}
      </div>
      {showRules && <RulesOverlay onClose={closeRules} />}
    </>
  );
}
