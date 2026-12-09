import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ClickSoundButton } from '../components/ClickSoundButton';
import { ArenaEnemyOverlay } from '../features/arena/components/ArenaEnemyOverlay';
import { monsterCombatPortraits } from '../features/gameplay/components/combatPortraits';
import { useClickSound } from '../hooks/useClickSound';
import type { MonsterId } from '../types/game';
import { getArenaMonsterDetails } from '../utils/arenaCatalog';
import { localBalanceAvailable } from '../utils/localBalance';
import { MONSTER_CATALOG } from '../utils/monsterCatalog';
import { getSharedMonsterHealth } from '../utils/monsterFactory';

const monsters = Object.values(MONSTER_CATALOG);

export function ArenaScreen() {
  const navigate = useNavigate();
  const playClickSound = useClickSound();
  const [selectedMonsterId, setSelectedMonsterId] = useState<MonsterId | null>(null);
  const [activeMonsterId, setActiveMonsterId] = useState<MonsterId | null>(null);
  const monsterButtonRefs = useRef<Record<MonsterId, HTMLButtonElement | null>>({
    goblin: null,
    witch: null,
    shade: null,
    'golem-lord': null,
  });
  const selectedDetails = useMemo(
    () => selectedMonsterId ? getArenaMonsterDetails(selectedMonsterId) : null,
    [selectedMonsterId],
  );

  const focusMonster = useCallback((monsterId: MonsterId) => {
    setActiveMonsterId(monsterId);
    monsterButtonRefs.current[monsterId]?.focus();
  }, []);

  const openMonster = useCallback((monsterId: MonsterId) => {
    playClickSound();
    monsterButtonRefs.current[monsterId]?.focus();
    setSelectedMonsterId(monsterId);
  }, [playClickSound]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const clearKeyboardSelection = () => setActiveMonsterId(null);
    window.addEventListener('mousemove', clearKeyboardSelection);
    return () => window.removeEventListener('mousemove', clearKeyboardSelection);
  }, []);

  const handleGridKeyDown = useCallback((event: KeyboardEvent) => {
    if (selectedMonsterId) {
      return;
    }

    const monsterIds = monsters.map(({ id }) => id);
    const focusedMonsterId = monsterIds.find((monsterId) => (
      monsterButtonRefs.current[monsterId] === document.activeElement
    ));
    if (!focusedMonsterId && event.target instanceof HTMLElement && event.target.closest('a, button')) return;
    const selection = focusedMonsterId ?? activeMonsterId;
    const currentIndex = selection === null ? -1 : monsterIds.indexOf(selection);

    if (['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      const direction = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
      const nextIndex = currentIndex === -1
        ? 0
        : (currentIndex + direction + monsterIds.length) % monsterIds.length;
      focusMonster(monsterIds[nextIndex]);
      playClickSound();
      return;
    }

    if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault();
      if (selection === null) {
        focusMonster(monsterIds[0]);
        playClickSound();
      } else {
        openMonster(selection);
      }
    }
  }, [activeMonsterId, focusMonster, openMonster, playClickSound, selectedMonsterId]);

  useEffect(() => {
    window.addEventListener('keydown', handleGridKeyDown);
    return () => window.removeEventListener('keydown', handleGridKeyDown);
  }, [handleGridKeyDown]);

  return (
    <main className="woodland-screen px-4 py-8 sm:px-6 md:px-10 md:py-10">
      <div className="mx-auto w-full max-w-6xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="woodland-heading text-4xl sm:text-5xl">Arena</h1>
          <nav className="flex flex-wrap gap-3" aria-label="Arena">
            <Link to="/arena/library" className="woodland-button" onClick={playClickSound}>Library</Link>
            {localBalanceAvailable() && <Link to="/arena/balance" className="woodland-button" onClick={playClickSound}>Balance</Link>}
            <ClickSoundButton title="Back to Menu" action={() => navigate('/')} className="woodland-button" />
          </nav>
        </header>

        <section aria-label="Enemies" className="mt-8 grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-5">
          {monsters.map((monster) => (
            <button
              key={monster.id}
              ref={(element) => {
                monsterButtonRefs.current[monster.id] = element;
              }}
              type="button"
              onClick={() => openMonster(monster.id)}
              onFocus={(event) => {
                if (event.currentTarget.matches(':focus-visible')) {
                  setActiveMonsterId(monster.id);
                }
              }}
              onPointerDown={() => setActiveMonsterId(null)}
              data-active={activeMonsterId === monster.id ? 'true' : undefined}
              className="woodland-panel arena-enemy"
              aria-label={`View ${monster.name} details`}
            >
              <img src={monsterCombatPortraits[monster.id]} alt="" className="arena-enemy__portrait" />
              <div className="space-y-1 px-4 py-3">
                <h2 className="text-2xl">{monster.name}</h2>
                <div className="woodland-muted flex items-center justify-between gap-2 text-sm">
                  <span>{getSharedMonsterHealth(monster)} HP</span>
                  {monster.isBoss && <span className="text-[#ffc4a3]">Boss</span>}
                </div>
              </div>
            </button>
          ))}
        </section>

      </div>

      {selectedDetails && (
        <ArenaEnemyOverlay details={selectedDetails} onClose={() => setSelectedMonsterId(null)} />
      )}
    </main>
  );
}
