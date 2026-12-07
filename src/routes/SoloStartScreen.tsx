import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClickSoundButton } from '../components/ClickSoundButton';
import { SharedAdventureView } from '../features/gameplay/components/SharedAdventureView';
import { useUIStore } from '../state/stores/uiStore';
import { createAdventureSession, type AdventureSession } from '../utils/adventureSession';
import { getLongestSoloRun, loadSoloState, saveSoloState } from '../utils/soloPersistence';

export function SoloStartScreen() {
  const navigate = useNavigate();
  const [saved, setSaved] = useState(loadSoloState);
  const [session, setSession] = useState<AdventureSession | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const best = Math.max(getLongestSoloRun(), saved?.run.wins ?? 0);

  useEffect(() => {
    if (!session) menuRef.current?.querySelector<HTMLButtonElement>('[data-entry] button')?.focus();
  }, [session, saved]);

  function enter(next: AdventureSession) {
    useUIStore.getState().markMusicSessionStarted();
    setSession(next);
  }

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      navigate('/');
      return;
    }
    const offset = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!offset) return;
    const buttons = Array.from(menuRef.current?.querySelectorAll('button') ?? []);
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    event.preventDefault();
    buttons[(index + offset + buttons.length) % buttons.length]?.focus();
  }

  if (session) return <SharedAdventureView initialSession={session} onExit={() => {
    setSaved(loadSoloState());
    setSession(null);
  }} />;

  return (
    <main className="pixel-screen relative flex min-h-screen items-center justify-center overflow-hidden px-6 py-10">
      <div ref={menuRef} onKeyDown={moveFocus} className="relative w-full max-w-140">
        <div className="flex items-center justify-between gap-4">
          <ClickSoundButton title="← Back" action={() => navigate('/')}
            className="pixel-button pixel-button--utility pixel-button--compact w-auto" />
          {best > 0 && <p className="font-pixel text-xs uppercase text-[#b5d3bd]">Longest Run · {best} wins</p>}
        </div>
        <section className="pixel-panel mt-5 p-2">
          <div className="pixel-panel-inset px-6 py-7 text-center md:px-10 md:py-9">
            <h1 className="font-pixel text-4xl uppercase leading-none text-[#fff8d8] md:text-5xl">Adventure</h1>
          </div>
        </section>
        <div className="mt-5 flex flex-col gap-4">
          {saved && <div data-entry><ClickSoundButton title="Continue Run" action={() => {
            const next = loadSoloState();
            if (next) enter(next);
            else setSaved(null);
          }} className="pixel-button pixel-button--utility" /></div>}
          <div data-entry><ClickSoundButton title="New Run" action={() => {
            const next = createAdventureSession();
            saveSoloState(next);
            enter(next);
          }} className="pixel-button pixel-button--primary" /></div>
        </div>
      </div>
    </main>
  );
}
