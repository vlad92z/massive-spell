import { Link } from 'react-router-dom';
import { useClickSound } from '../../../hooks/useClickSound';
import type { CombatCardDefinition } from '../../../types/sharedCombat';
import { getArenaLibrary } from '../../../utils/arenaCatalog';
import { SharedRuneCard } from '../../gameplay/components/SharedRuneCard';

const disciplines = getArenaLibrary();

function LibraryRuneList({ label, cards }: { label: string; cards: CombatCardDefinition[] }) {
  return (
    <div>
      <h3 className="mb-3 text-xs uppercase tracking-wider text-[#b5d3bd]">{label}</h3>
      <ul className="flex flex-wrap gap-x-3 gap-y-4">
        {cards.map((card, index) => (
          <li key={`${card.id}-${index}`}>
            <SharedRuneCard card={card} size="compact" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ArenaLibrary() {
  const playClickSound = useClickSound();

  return (
    <main className="pixel-screen min-h-screen px-3 py-8 font-pixel sm:px-6 md:px-10">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="pixel-game-panel flex flex-wrap items-center justify-between gap-4 p-5">
          <h1 className="pixel-section-title text-2xl">Library</h1>
          <Link to="/arena" className="pixel-game-button px-4 py-3 text-xs" onClick={playClickSound}>Back to Arena</Link>
        </header>
        <nav aria-label="Jump to Discipline" className="flex flex-wrap gap-2">
          {disciplines.map(({ discipline }) => (
            <a key={discipline.id} href={`#${discipline.id}`} className="pixel-game-button px-3 py-2 text-xs" onClick={playClickSound}>
              {discipline.name}
            </a>
          ))}
        </nav>
        {disciplines.map(({ discipline, starterCards, rewardCards }) => (
          <section key={discipline.id} id={discipline.id} aria-labelledby={`${discipline.id}-title`} className="pixel-game-panel scroll-mt-4 p-2 pb-4 sm:p-4">
            <h2 id={`${discipline.id}-title`} className="pixel-section-title mb-4 text-lg">{discipline.name}</h2>
            <div className="flex flex-wrap items-start gap-x-8 gap-y-6">
              <LibraryRuneList label="Starter deck" cards={starterCards} />
              {rewardCards.length > 0 && <LibraryRuneList label="Rewards" cards={rewardCards} />}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
