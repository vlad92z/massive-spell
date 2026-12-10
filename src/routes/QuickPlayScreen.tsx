import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClickSoundButton } from '../components/ClickSoundButton';
import { DisciplineDraftView } from '../features/gameplay/components/DisciplineDraftView';
import { GameStartMenu } from '../features/gameplay/components/GameStartMenu';
import { SharedCombatView } from '../features/gameplay/components/SharedCombatView';
import { useGameSession } from '../features/gameplay/hooks/useGameSession';
import type { CombatEngine } from '../types/combatEngine';
import { localCombatEngine } from '../utils/localCombatEngine';
import { useUIStore } from '../state/stores/uiStore';
import { trackEvent } from '../utils/mixpanel';
import { MONSTER_CATALOG } from '../utils/monsterCatalog';
import { advanceQuickPlay, createQuickPlaySession, QUICK_PLAY_ROSTER } from '../utils/quickPlay';
import type { QuickPlayAction, QuickPlaySession } from '../utils/quickPlay';
import { loadQuickPlayState, saveQuickPlayState } from '../utils/quickPlayPersistence';

const OPPONENT_ACTION_DELAY_MS = 350;
const opponentAction: QuickPlayAction = { type: 'opponent-step' };

function loadSavedPhase() {
  const saved = loadQuickPlayState();
  if (!saved) return null;
  return saved.match ? 'combat' : 'draft';
}

export function QuickPlayScreen({ combatEngine = localCombatEngine }: { combatEngine?: CombatEngine }) {
  const navigate = useNavigate();
  const [savedPhase, setSavedPhase] = useState(loadSavedPhase);
  const [entry, setEntry] = useState<QuickPlaySession | null>(null);

  function enter(session: QuickPlaySession) {
    useUIStore.getState().markMusicSessionStarted();
    setEntry(session);
  }

  if (entry) return <QuickPlayGame initialSession={entry} combatEngine={combatEngine} onExit={() => {
    setSavedPhase(loadSavedPhase());
    setEntry(null);
  }} />;

  return <GameStartMenu title="Quick Play" onBack={() => navigate('/')} continueLabel="Continue" newLabel="New Game"
    continueDescription={savedPhase === 'combat' ? 'Match in progress' : 'Draft in progress'}
    onContinue={savedPhase ? () => {
      const saved = loadQuickPlayState();
      if (!saved) {
        setSavedPhase(null);
        return;
      }
      trackEvent('Quick Play Continued', { phase: saved.match ? 'combat' : 'draft' });
      enter(saved);
    } : undefined}
    onNew={() => {
      const session = createQuickPlaySession();
      saveQuickPlayState(session);
      trackEvent('Quick Play Draft Started');
      enter(session);
    }} />;
}

function persistQuickPlay(previous: QuickPlaySession, next: QuickPlaySession) {
  saveQuickPlayState(next);
  const match = next.match;
  if (match && !previous.match) trackEvent('Quick Play Started', {
    disciplines: match.sides.player.draftedDisciplines, firstSeat: match.rules.firstSeat,
  });
  if (match?.result) trackEvent('Quick Play Completed', match.result);
}

function QuickPlayGame({ initialSession, onExit, combatEngine }: {
  initialSession: QuickPlaySession;
  onExit: () => void;
  combatEngine: CombatEngine;
}) {
  const advance = useCallback((session: QuickPlaySession, action: QuickPlayAction, signal: AbortSignal) =>
    advanceQuickPlay(session, action, combatEngine, signal), [combatEngine]);
  const { session, boardMotion, handCardBoundsRef, request, act, commit } = useGameSession({
    initialSession, advance, onCommit: persistQuickPlay, opponentAction, opponentDelay: OPPONENT_ACTION_DELAY_MS, waitForMotion: true,
  });
  const { draft, match } = session;
  const playAgain = useRef<HTMLButtonElement>(null);
  const finished = !!match?.result && !boardMotion;
  useEffect(() => {
    if (finished) playAgain.current?.focus();
  }, [finished]);

  const exit = <ClickSoundButton title="Back to Quick Play" action={onExit} />;

  if (draft) return <DisciplineDraftView draft={draft} roster={QUICK_PLAY_ROSTER} monster={MONSTER_CATALOG.goblin} actions={exit} request={request}
    onPick={(disciplineId) => act({ type: 'pick', disciplineId })} onStart={() => act({ type: 'start-match' })} />;

  return (
    <SharedCombatView match={match} boardMotion={boardMotion} handCardBoundsRef={handCardBoundsRef} request={request} dispatch={act} actions={(
      <>
        {exit}
        {finished && <button ref={playAgain} type="button" onClick={() => {
          trackEvent('Quick Play Draft Started');
          commit(createQuickPlaySession());
        }}>Play Again</button>}
      </>
    )} />
  );
}
