import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GameStartMenu } from '../features/gameplay/components/GameStartMenu';
import { SharedAdventureView } from '../features/gameplay/components/SharedAdventureView';
import { useUIStore } from '../state/stores/uiStore';
import type { CombatEngine } from '../types/combatEngine';
import { createAdventureSession, type AdventureSession } from '../utils/adventureSession';
import { getLongestSoloRun, loadSoloState, saveSoloState } from '../utils/soloPersistence';

export function SoloStartScreen({ combatEngine }: { combatEngine?: CombatEngine }) {
  const navigate = useNavigate();
  const [saved, setSaved] = useState(loadSoloState);
  const [session, setSession] = useState<AdventureSession | null>(null);
  const best = Math.max(getLongestSoloRun(), saved?.run.wins ?? 0);

  function enter(next: AdventureSession) {
    useUIStore.getState().markMusicSessionStarted();
    setSession(next);
  }

  if (session) return <SharedAdventureView initialSession={session} combatEngine={combatEngine} onExit={() => {
    setSaved(loadSoloState());
    setSession(null);
  }} />;

  return <GameStartMenu title="Adventure" onBack={() => navigate('/')} continueLabel="Continue Run" newLabel="New Run"
    aside={best > 0 && <p className="woodland-muted text-sm">Longest Run · {best} wins</p>}
    onContinue={saved ? () => {
      const next = loadSoloState();
      if (next) enter(next);
      else setSaved(null);
    } : undefined}
    onNew={() => {
      const next = createAdventureSession();
      saveSoloState(next);
      enter(next);
    }} />;
}
