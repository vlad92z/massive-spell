import { useCallback, useEffect, useRef, useState } from 'react';
import type { MapTravelTarget } from '../../../types/game';
import type { MatchCommand } from '../../../types/sharedCombat';
import { advanceAdventure, createAdventureSession, discoverAdventureRoad, type AdventureSession } from '../../../utils/adventureSession';
import { flushBalanceRecords, localBalanceAvailable, recordAdventureBalance } from '../../../utils/localBalance';
import { trackEvent } from '../../../utils/mixpanel';
import { MONSTER_CATALOG } from '../../../utils/monsterCatalog';
import { SHARED_COMBAT_CATALOG } from '../../../utils/sharedCombatCatalog';
import { saveSoloState, updateLongestSoloRun } from '../../../utils/soloPersistence';
import { AdventureShell } from './AdventureShell';
import { AdventureRewardModal } from './AdventureRewardModal';
import { CombatLog } from './CombatLog';
import { DisciplineDraftView } from './DisciplineDraftView';
import { RulesOverlay } from './RulesOverlay';
import { SharedCombatView } from './SharedCombatView';
import { getCombatBoardMotion, type CombatBoardMotion, type GetHandArtworkPosition } from './combatBoardMotion';
import { SoloMapBoard } from './map/SoloMapBoard';

const OPPONENT_ACTION_DELAY_MS = 2000;

export function SharedAdventureView({ initialSession, onExit }: { initialSession: AdventureSession; onExit: () => void }) {
  const [session, setSession] = useState(initialSession);
  const current = useRef(initialSession);
  const { run, draft, match, reward } = session;
  const encounter = run.map.activeEncounter;
  const mapRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLHeadingElement>(null);
  const previousPhase = useRef<AdventureSession['run']['phase'] | null>(null);
  const rulesButton = useRef<HTMLButtonElement>(null);
  const handArtworkPosition = useRef<GetHandArtworkPosition>(null);
  const [showRules, setShowRules] = useState(false);
  const [boardMotion, setBoardMotion] = useState<CombatBoardMotion | null>(null);
  const showingCombat = !!match && (run.phase === 'encounter' || !!boardMotion);
  const visiblePhase = showingCombat ? 'encounter' : run.phase;
  const rewardOpen = visiblePhase === 'reward';

  const commit = useCallback((next: AdventureSession) => {
    const previous = current.current;
    if (next === previous) return next;
    if (next.run.wins > previous.run.wins) updateLongestSoloRun(next.run.wins);
    current.current = next;
    saveSoloState(next);
    const battle = next.match;
    const oldBattle = previous.match;
    if (battle && oldBattle && battle !== oldBattle && previous.run.phase === 'encounter') {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      setBoardMotion(reducedMotion ? null : getCombatBoardMotion(oldBattle, battle, handArtworkPosition.current ?? undefined));
    }
    setSession(next);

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

  const act = useCallback((action: Parameters<typeof advanceAdventure>[1]) => {
    const onMatchCompleted = localBalanceAvailable() ? (...args: Parameters<typeof recordAdventureBalance>) => {
      queueMicrotask(() => recordAdventureBalance(...args));
    } : undefined;
    return commit(advanceAdventure(current.current, action, onMatchCompleted));
  }, [commit]);

  useEffect(() => {
    if (localBalanceAvailable()) void flushBalanceRecords();
  }, []);

  useEffect(() => {
    if (!boardMotion) return;
    const timeout = window.setTimeout(() => setBoardMotion(null), boardMotion.duration);
    return () => window.clearTimeout(timeout);
  }, [boardMotion]);

  useEffect(() => {
    if (run.phase !== 'encounter' || match?.activeSeat !== 'opponent' || match.result) return;
    const timeout = window.setTimeout(() => act({ type: 'opponent-step' }), OPPONENT_ACTION_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [act, match, run.phase]);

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
    const restoreMapFocus = visiblePhase === 'map' && previousPhase.current !== 'map';
    previousPhase.current = visiblePhase;
    if (restoreMapFocus) mapRef.current?.querySelector<HTMLElement>('[data-map-current="true"]')?.focus();
    if (visiblePhase === 'victory' || visiblePhase === 'defeat') endRef.current?.focus();
  }, [visiblePhase]);

  function closeRules() {
    setShowRules(false);
    window.requestAnimationFrame(() => rulesButton.current?.focus());
  }

  const rulesAction = <button ref={rulesButton} type="button" className="pixel-button pixel-button--utility pixel-button--compact w-auto"
    disabled={match?.pendingTarget?.seat === 'player'} onClick={() => setShowRules(true)}>How to Play</button>;
  const exitAction = <button type="button" className="pixel-button pixel-button--utility pixel-button--compact w-auto" onClick={onExit}>Back to Adventure</button>;
  const actions = <div className="flex flex-wrap items-center justify-end gap-2">{rulesAction}{exitAction}</div>;
  const encounterActions = <>{exitAction}{rulesAction}</>;

  const lastCombatLog = match?.result && (
    <details className="mt-4 text-[#fff8d8]">
      <summary className="cursor-pointer">View last combat log</summary>
      <CombatLog match={match} catalog={SHARED_COMBAT_CATALOG} />
    </details>
  );

  return (
    <>
      <div className="pixel-screen min-h-dvh" inert={showRules}>
        {showingCombat && <SharedCombatView match={match} boardMotion={boardMotion} handArtworkRef={handArtworkPosition}
          actions={encounterActions} dispatch={dispatchCombat} />}
        {visiblePhase === 'encounter' && !match && encounter && draft && (
          <DisciplineDraftView
            draft={draft} roster={run.roster} monster={MONSTER_CATALOG[encounter.monsterId]}
            actions={encounterActions} onPick={(disciplineId) => act({ type: 'pick', disciplineId })} onStart={() => act({ type: 'start-match' })} />
        )}
        {(visiblePhase === 'victory' || visiblePhase === 'defeat') && (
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
        {(visiblePhase === 'map' || rewardOpen) && (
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
