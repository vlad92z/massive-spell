import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useClickSound } from '../hooks/useClickSound';
import { useNavigate } from 'react-router-dom';
import { ClickSoundButton } from '../components/ClickSoundButton';
import { DisciplineDraftView } from '../features/gameplay/components/DisciplineDraftView';
import { GameStartMenu } from '../features/gameplay/components/GameStartMenu';
import { SharedCombatView } from '../features/gameplay/components/SharedCombatView';
import { useGameSession } from '../features/gameplay/hooks/useGameSession';
import type { CombatEngine } from '../types/combatEngine';
import type { MatchResult } from '../types/sharedCombat';
import { localCombatEngine } from '../utils/localCombatEngine';
import { useUIStore } from '../state/stores/uiStore';
import { trackEvent } from '../utils/mixpanel';
import { MONSTER_CATALOG } from '../utils/monsterCatalog';
import { advanceQuickPlay, createQuickPlaySession } from '../utils/quickPlay';
import type { QuickPlayAction, QuickPlaySession } from '../utils/quickPlay';
import { loadQuickPlayState, saveQuickPlayState } from '../utils/quickPlayPersistence';

const OPPONENT_ACTION_DELAY_MS = 350;
const opponentAction: QuickPlayAction = { type: 'opponent-step' };
const passAction: QuickPlayAction = { type: 'end-turn', seat: 'player' };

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

  return <GameStartMenu title="Quick Play" titleGlow onBack={() => navigate('/')} continueLabel="Continue" newLabel="New Game"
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
  if (match?.lineControl) {
    for (const entry of match.combatLog.slice(previous.match?.combatLog.length ?? 0)) {
      if (entry.events.some((event) => event.type === 'turn-passed')) trackEvent('Quick Play Turn Passed', { seat: entry.seat, turn: entry.turn });
    }
  }
}

function QuickPlayGame({ initialSession, onExit, combatEngine }: {
  initialSession: QuickPlaySession;
  onExit: () => void;
  combatEngine: CombatEngine;
}) {
  const advance = useCallback((session: QuickPlaySession, action: QuickPlayAction, signal: AbortSignal) =>
    advanceQuickPlay(session, action, combatEngine, signal), [combatEngine]);
  const { session, boardMotion, handCardBoundsRef, request, act, commit } = useGameSession({
    initialSession, advance, onCommit: persistQuickPlay, opponentAction, passAction, opponentDelay: OPPONENT_ACTION_DELAY_MS, waitForMotion: true,
  });
  const { draft, match } = session;
  const playAgain = useRef<HTMLButtonElement>(null);
  const finished = !!match?.result && !boardMotion;
  const startAgain = () => {
    trackEvent('Quick Play Draft Started');
    commit(createQuickPlaySession());
  };

  const exit = <ClickSoundButton title="Back" action={onExit} />;

  if (draft) return <DisciplineDraftView draft={draft} monster={MONSTER_CATALOG.goblin}
    actions={exit} request={request}
    onPick={(disciplineId) => act({ type: 'pick', disciplineId })} onOpponentPick={() => act({ type: 'opponent-draft-pick' })} opponentDelay={OPPONENT_ACTION_DELAY_MS}
    onStart={() => act({ type: 'start-match' })} />;

  return (
    <SharedCombatView match={match} boardMotion={boardMotion} handCardBoundsRef={handCardBoundsRef} request={request} dispatch={act} actions={(
      <>
        {exit}
        {finished && <FinishedMatchActions refocusRef={playAgain} winner={match.result!.winner}
          reason={match.result!.reason} onPlayAgain={startAgain} />}
      </>
    )} />
  );
}

function FinishedMatchActions({ refocusRef, winner, reason, onPlayAgain }: {
  refocusRef: React.RefObject<HTMLButtonElement | null>;
  winner: 'player' | 'opponent' | null;
  reason: MatchResult['reason'];
  onPlayAgain: () => void;
}) {
  const [open, setOpen] = useState(true);
  const dialogRef = useRef<HTMLDivElement>(null);
  const playClick = useClickSound();
  const result = winner === 'player' ? 'Victory' : winner === 'opponent' ? 'Defeat' : 'Draw';

  useEffect(() => {
    if (open) dialogRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    else refocusRef.current?.focus();
  }, [open, refocusRef]);

  function trapTab(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return;
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (document.activeElement === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }

  const start = () => { playClick(); onPlayAgain(); };
  return <>
    <button ref={refocusRef} type="button" className="woodland-button" onClick={start}>Play Again</button>
    {open && <div className="woodland-dialog-backdrop">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="quick-play-result"
        className="woodland-panel woodland-dialog w-full max-w-xl p-8 text-center sm:p-12" onKeyDown={trapTab}>
        <h2 id="quick-play-result" className="woodland-heading text-5xl sm:text-6xl">{result}</h2>
        {reason === 'timeout' && <p className="woodland-muted mt-3">Round limit reached</p>}
        {reason === 'stalemate' && <p className="woodland-muted mt-3">Neither side could play</p>}
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button type="button" className="woodland-button woodland-button--primary" onClick={start}>Play Again</button>
          <button type="button" className="woodland-button" onClick={() => { playClick(); setOpen(false); }}>Dismiss</button>
        </div>
      </div>
    </div>}
  </>;
}
