import { Link } from 'react-router-dom';
import { useClickSound } from '../../../hooks/useClickSound';
import type { CombatCardDefinition } from '../../../types/sharedCombat';
import { getArenaLibrary } from '../../../utils/arenaCatalog';
import { SharedRuneCard } from '../../gameplay/components/SharedRuneCard';

const disciplines = getArenaLibrary();

function LibraryRuneList({ label, cards }: { label: string; cards: CombatCardDefinition[] }) {
  return (
    <div>
      <h3 className="woodland-muted mb-3 text-base">{label}</h3>
      <ul className="flex flex-wrap gap-x-3 gap-y-4">
        {cards.map((card, index) => (
          <li key={`${card.id}-${index}`}>
            <SharedRuneCard powerOnly card={card} size="compact" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ArenaLibrary() {
  const playClickSound = useClickSound();

  return (
    <main className="woodland-screen relative px-4 pb-8 pt-24 sm:px-6 md:px-10 md:pb-10">
      <div className="woodland-menu__toolbar"><Link to="/arena" className="woodland-button" onClick={playClickSound}>Back</Link></div>
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="woodland-heading text-4xl sm:text-5xl">Library</h1>
        </header>
        <nav aria-label="Jump to Discipline" className="flex flex-wrap gap-2">
          {disciplines.map(({ discipline }) => (
            <a key={discipline.id} href={`#${discipline.id}`} className="woodland-button" onClick={playClickSound}>
              {discipline.name}
            </a>
          ))}
        </nav>
        {disciplines.map(({ discipline, starterCards, rewardCards }) => (
          <section key={discipline.id} id={discipline.id} aria-labelledby={`${discipline.id}-title`} className="woodland-panel scroll-mt-4 p-3 sm:p-5">
            <h2 id={`${discipline.id}-title`} className="mb-4 text-2xl">{discipline.name}</h2>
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
