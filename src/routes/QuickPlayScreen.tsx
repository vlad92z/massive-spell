import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClickSoundButton } from '../components/ClickSoundButton';
import { DisciplineDraftView } from '../features/gameplay/components/DisciplineDraftView';
import { GameStartMenu } from '../features/gameplay/components/GameStartMenu';
import { getCombatBoardMotion, type CombatBoardMotion, type GetHandArtworkPosition } from '../features/gameplay/components/combatBoardMotion';
import { SharedCombatView } from '../features/gameplay/components/SharedCombatView';
import { useUIStore } from '../state/stores/uiStore';
import { trackEvent } from '../utils/mixpanel';
import { MONSTER_CATALOG } from '../utils/monsterCatalog';
import { advanceQuickPlay, createQuickPlaySession, QUICK_PLAY_ROSTER } from '../utils/quickPlay';
import type { QuickPlaySession } from '../utils/quickPlay';
import { loadQuickPlayState, saveQuickPlayState } from '../utils/quickPlayPersistence';

const OPPONENT_ACTION_DELAY_MS = 350;
function loadSavedPhase() {
  const saved = loadQuickPlayState();
  if (!saved) return null;
  return saved.match ? 'combat' : 'draft';
}

export function QuickPlayScreen() {
  const navigate = useNavigate();
  const [savedPhase, setSavedPhase] = useState(loadSavedPhase);
  const [entry, setEntry] = useState<QuickPlaySession | null>(null);

  function enter(session: QuickPlaySession) {
    useUIStore.getState().markMusicSessionStarted();
    setEntry(session);
  }

  if (entry) return <QuickPlayGame initialSession={entry} onExit={() => {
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

function QuickPlayGame({ initialSession, onExit }: { initialSession: QuickPlaySession; onExit: () => void }) {
  const [session, setSession] = useState(initialSession);
  const [motion, setMotion] = useState<CombatBoardMotion | null>(null);
  const current = useRef(initialSession);
  const handArtwork = useRef<GetHandArtworkPosition>(null);
  const playAgain = useRef<HTMLButtonElement>(null);
  const { draft, match } = session;

  const commit = useCallback((next: QuickPlaySession) => {
    const previous = current.current;
    if (next === previous) return null;

    current.current = next;
    saveQuickPlayState(next);
    const before = previous.match;
    const after = next.match;
    setMotion(before && after && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? getCombatBoardMotion(before, after, handArtwork.current ?? undefined) : null);
    setSession(next);

    if (after && !before) trackEvent('Quick Play Started', {
      disciplines: after.sides.player.draftedDisciplines, firstSeat: after.rules.firstSeat,
    });
    if (after?.result) trackEvent('Quick Play Completed', after.result);
    return after;
  }, []);

  const act = useCallback((action: Parameters<typeof advanceQuickPlay>[1]) =>
    commit(advanceQuickPlay(current.current, action)), [commit]);

  useEffect(() => {
    if (!motion) return;
    const timer = window.setTimeout(() => setMotion(null), motion.duration);
    return () => window.clearTimeout(timer);
  }, [motion]);

  useEffect(() => {
    if (motion || !match || match.result || match.activeSeat !== 'opponent') return;
    const timer = window.setTimeout(() => act({ type: 'opponent-step' }), OPPONENT_ACTION_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [act, match, motion]);

  const finished = !!match?.result && !motion;
  useEffect(() => {
    if (finished) playAgain.current?.focus();
  }, [finished]);

  const exit = <ClickSoundButton title="Back to Quick Play" action={onExit} />;

  if (draft) return <DisciplineDraftView draft={draft} roster={QUICK_PLAY_ROSTER} monster={MONSTER_CATALOG.goblin} actions={exit}
    onPick={(disciplineId) => act({ type: 'pick', disciplineId })} onStart={() => act({ type: 'start-match' })} />;

  return (
    <SharedCombatView match={match} boardMotion={motion} handArtworkRef={handArtwork} dispatch={act} actions={(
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
