import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GameTransition } from '../../../types/combatEngine';
import type { SharedMatch } from '../../../types/sharedCombat';
import { getCombatBoardMotion } from '../components/combatBoardMotion';
import type { CombatBoardMotion, GetHandCardBounds } from '../components/combatBoardMotion';

export type CombatRequestStatus = 'idle' | 'pending' | 'failed';
export interface CombatRequestState {
  status: CombatRequestStatus;
  retry: () => void;
}

interface GameSessionOptions<Session, Action> {
  initialSession: Session;
  advance: (session: Session, action: Action, signal: AbortSignal) => GameTransition<Session>;
  onCommit: (previous: Session, next: Session, action?: Action) => void;
  opponentAction: Action;
  opponentDelay: number;
  waitForMotion?: boolean;
}

export function useGameSession<Session extends { match: SharedMatch | null }, Action extends { type: string }>({
  initialSession, advance, onCommit, opponentAction, opponentDelay, waitForMotion,
}: GameSessionOptions<Session, Action>) {
  const [session, setSession] = useState(initialSession);
  const [boardMotion, setBoardMotion] = useState<CombatBoardMotion | null>(null);
  const [requestStatus, setRequestStatus] = useState<CombatRequestStatus>('idle');
  const current = useRef(initialSession);
  const handCardBoundsRef = useRef<GetHandCardBounds>(null);
  const pending = useRef<AbortController | null>(null);
  const failed = useRef<{ action: Action } | null>(null);

  const commit = useCallback((next: Session, action?: Action) => {
    const previous = current.current;
    if (next === previous) return;
    const before = previous.match;
    const after = next.match;
    current.current = next;
    onCommit(previous, next, action);
    if (before !== after) {
      setBoardMotion(after && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? getCombatBoardMotion(before, after, handCardBoundsRef.current ?? undefined) : null);
    }
    setSession(next);
  }, [onCommit]);

  const act = useCallback(async (action: Action) => {
    if (pending.current || failed.current) return;
    const controller = new AbortController();
    const previous = current.current;
    pending.current = controller;

    try {
      const transition = advance(previous, action, controller.signal);
      const isAsync = 'then' in transition;
      if (isAsync) setRequestStatus('pending');
      const next = isAsync ? await transition : transition;
      if (controller.signal.aborted || current.current !== previous) return;
      if (action.type === opponentAction.type && next === previous) throw new Error('Opponent step did not advance the match');
      commit(next, action);
    } catch (error) {
      if (controller.signal.aborted || current.current !== previous) return;
      console.error('Failed to advance the game', error);
      failed.current = { action };
    } finally {
      if (pending.current === controller) pending.current = null;
      if (!controller.signal.aborted) setRequestStatus(failed.current ? 'failed' : 'idle');
    }
  }, [advance, commit, opponentAction.type]);

  function retry() {
    if (!failed.current) return;
    const { action } = failed.current;
    failed.current = null;
    void act(action);
  }

  useLayoutEffect(() => () => {
    pending.current?.abort();
    pending.current = null;
  }, []);

  useEffect(() => {
    if (!boardMotion) return;
    const timer = window.setTimeout(() => setBoardMotion(null), boardMotion.duration);
    return () => window.clearTimeout(timer);
  }, [boardMotion]);

  const match = session.match;
  const opponentPaused = requestStatus !== 'idle' || !!boardMotion?.turnPlayback || !!boardMotion?.pileTransfers.length
    || (waitForMotion && !!boardMotion);
  useEffect(() => {
    if (opponentPaused || match?.activeSeat !== 'opponent' || match.result) return;
    const timer = window.setTimeout(() => void act(opponentAction), opponentDelay);
    return () => window.clearTimeout(timer);
  }, [act, match, opponentAction, opponentDelay, opponentPaused]);

  const request: CombatRequestState = { status: requestStatus, retry };
  return { session, current, boardMotion, handCardBoundsRef, request, act, commit };
}
