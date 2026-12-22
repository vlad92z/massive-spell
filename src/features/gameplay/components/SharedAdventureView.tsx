import { useCallback, useEffect, useRef, useState } from 'react';
import type { CombatEngine } from '../../../types/combatEngine';
import type { MapTravelTarget } from '../../../types/game';
import type { MatchCommand } from '../../../types/sharedCombat';
import { advanceAdventure, createAdventureSession, discoverAdventureRoad } from '../../../utils/adventureSession';
import type { AdventureAction, AdventureSession } from '../../../utils/adventureSession';
import { localCombatEngine } from '../../../utils/localCombatEngine';
import { flushBalanceRecords, localBalanceAvailable, recordAdventureBalance } from '../../../utils/localBalance';
import { trackEvent } from '../../../utils/mixpanel';
import { MONSTER_CATALOG } from '../../../utils/monsterCatalog';
import { LINE_CONTROL_CATALOG, SHARED_COMBAT_CATALOG } from '../../../utils/sharedCombatCatalog';
import { saveSoloState, updateLongestSoloRun } from '../../../utils/soloPersistence';
import { AdventureShell } from './AdventureShell';
import { AdventureRewardModal } from './AdventureRewardModal';
import { CombatLog } from './CombatLog';
import { DisciplineDraftView } from './DisciplineDraftView';
import { RulesOverlay } from './RulesOverlay';
import { SharedCombatView } from './SharedCombatView';
import { useGameSession } from '../hooks/useGameSession';
import { SoloMapBoard } from './map/SoloMapBoard';

const opponentAction: AdventureAction = { type: 'opponent-step' };
const passAction: AdventureAction = { type: 'combat', command: { type: 'end-turn', seat: 'player' } };
const OPPONENT_ACTION_DELAY_MS = 2000;

function persistAdventure(previous: AdventureSession, next: AdventureSession, action?: AdventureAction) {
  if (next.run.wins > previous.run.wins) updateLongestSoloRun(next.run.wins);
  saveSoloState(next);
  const battle = next.match;
  if (!battle) return;

  if (!previous.match && next.run.phase === 'encounter') {
    trackEvent('New Game', {
      game: next.run.wins + 1,
      enemy: next.run.map.activeEncounter?.monsterId,
      ...(battle.lineControl ? { objective: 'line-control' } : {
        enemyMaxHealth: battle.sides.opponent.maxHealth, startingHealth: battle.sides.player.maxHealth,
      }),
      disciplines: battle.sides.player.draftedDisciplines,
    });
  }
  if (battle.result && next.run.phase === 'defeat' && previous.run.phase === 'encounter') {
    trackEvent('Defeat', {
      game: next.run.wins + 1,
      enemy: previous.run.map.activeEncounter?.monsterId,
      ...(battle.lineControl ? { objective: 'line-control' } : {
        enemyMaxHealth: battle.sides.opponent.maxHealth, health: battle.sides.player.health,
      }),
      cause: battle.result.reason === 'timeout' ? 'round-limit' : battle.result.reason === 'health' ? 'health-zero' : battle.result.reason,
      disciplines: battle.sides.player.draftedDisciplines,
    });
  }
  if (battle.lineControl) {
    for (const entry of battle.combatLog.slice(previous.match?.combatLog.length ?? 0)) {
      if (entry.events.some((event) => event.type === 'turn-passed')) trackEvent('Turn Passed', { seat: entry.seat, turn: entry.turn });
    }
  }
  if (action?.type === 'combat' && action.command.type === 'draw-card') {
    trackEvent('Draw Card', {
      game: next.run.wins + 1,
      enemy: next.run.map.activeEncounter?.monsterId,
      focus: battle.sides.player.focus,
      discarded: battle.sides.player.hand.length === previous.match?.sides.player.hand.length,
    });
  }
}

export function SharedAdventureView({ initialSession, onExit, combatEngine = localCombatEngine }: {
  initialSession: AdventureSession;
  onExit: () => void;
  combatEngine?: CombatEngine;
}) {
  const advance = useCallback((session: AdventureSession, action: AdventureAction, signal: AbortSignal) =>
    advanceAdventure(session, action, {
      combatEngine,
      signal,
      onMatchCompleted: localBalanceAvailable() ? (...args) => {
        queueMicrotask(() => recordAdventureBalance(...args));
      } : undefined,
    }), [combatEngine]);
  const { session, current, boardMotion, handCardBoundsRef, request, act, commit } = useGameSession({
    initialSession, advance, onCommit: persistAdventure, opponentAction, passAction, opponentDelay: OPPONENT_ACTION_DELAY_MS,
  });
  const { run, draft, match, reward } = session;
  const encounter = run.map.activeEncounter;
  const mapRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLHeadingElement>(null);
  const previousPhase = useRef<AdventureSession['run']['phase'] | null>(null);
  const rulesButton = useRef<HTMLButtonElement>(null);
  const [showRules, setShowRules] = useState(false);
  const showingCombat = !!match && (run.phase === 'encounter' || !!boardMotion);
  const visiblePhase = showingCombat ? 'encounter' : run.phase;
  const rewardOpen = visiblePhase === 'reward';

  useEffect(() => {
    if (localBalanceAvailable()) void flushBalanceRecords();
  }, []);

  function dispatchCombat(command: MatchCommand) {
    void act({ type: 'combat', command });
  }

  const reveal = useCallback((target: Extract<MapTravelTarget, { kind: 'road' }>) => {
    const discovery = discoverAdventureRoad(current.current, target);
    if (!discovery) return null;
    commit(discovery.session);
    return discovery.arrivalTarget;
  }, [commit, current]);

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

  const rulesAction = <button ref={rulesButton} type="button" className="woodland-button"
    disabled={match?.pendingTarget?.seat === 'player'} onClick={() => setShowRules(true)}>How to Play</button>;
  const exitAction = <button type="button" className="woodland-button" onClick={onExit}>Back to Adventure</button>;
  const actions = <div className="flex flex-wrap items-center justify-end gap-2">{rulesAction}{exitAction}</div>;
  const encounterActions = <>{exitAction}{rulesAction}</>;

  const lastCombatLog = match?.result && (
    <details className="mt-4 text-[#fff8d8]">
      <summary className="cursor-pointer">View last combat log</summary>
      <CombatLog match={match} catalog={match.lineControl ? LINE_CONTROL_CATALOG : SHARED_COMBAT_CATALOG} />
    </details>
  );

  return (
    <>
      <div className="pixel-screen min-h-dvh" inert={showRules}>
        {showingCombat && <SharedCombatView match={match} boardMotion={boardMotion} handCardBoundsRef={handCardBoundsRef} request={request}
          actions={encounterActions} dispatch={dispatchCombat} />}
        {visiblePhase === 'encounter' && !match && encounter && draft && (
          <DisciplineDraftView
            draft={draft} monster={MONSTER_CATALOG[encounter.monsterId]}
            actions={encounterActions} request={request} onPick={(disciplineId) => act({ type: 'pick', disciplineId })} onOpponentPick={() => act({ type: 'opponent-draft-pick' })} opponentDelay={OPPONENT_ACTION_DELAY_MS}
            onStart={() => act({ type: 'start-match' })} />
        )}
        {(visiblePhase === 'victory' || visiblePhase === 'defeat') && (
          <main className="woodland-screen grid place-items-center p-4">
            <section className="woodland-panel max-w-xl space-y-5 p-5 text-center sm:p-10">
              <h1 ref={endRef} tabIndex={-1} className="woodland-heading text-3xl">{run.phase === 'victory' ? 'Adventure Victory' : match?.result?.winner === null ? 'Adventure Draw' : 'Adventure Defeat'}</h1>
              <p>{run.wins} encounters won</p>
              {match?.result?.reason === 'timeout' && <p>Round limit reached.</p>}
              {match?.result?.reason === 'stalemate' && <p>Both sides passed without changing the board.</p>}
              {lastCombatLog}
              <div className="flex flex-wrap justify-center gap-3">
                <button type="button" className="woodland-button woodland-button--primary" onClick={() => commit(createAdventureSession())}>New Run</button>
                <button type="button" className="woodland-button" onClick={onExit}>Back to Adventure</button>
              </div>
            </section>
          </main>
        )}
        {(visiblePhase === 'map' || rewardOpen) && (
          <AdventureShell overlays={rewardOpen && <AdventureRewardModal legacy={!!match && !match.lineControl} roster={run.roster} offers={run.offers} selection={reward}
            onOffer={(id) => act({ type: 'offer', id })}
            onReplacement={(id) => act({ type: 'replacement', id })}
            onSwap={() => act({ type: 'confirm-reward' })}
            onSkip={() => act({ type: 'skip-reward' })}>
            {lastCombatLog}
          </AdventureRewardModal>}>
            <div ref={mapRef} inert={rewardOpen} className="h-full">
              <SoloMapBoard map={run.map}
                revealMapRoadTarget={reveal} travelToMapTarget={travel}
                resources={<p className="text-xs text-[#f2c14e]">Wins · {run.wins}</p>}
                actions={actions}
              />
            </div>
          </AdventureShell>
        )}
      </div>
      {showRules && <RulesOverlay legacy={!!match && !match.lineControl} onClose={closeRules} />}
    </>
  );
}
