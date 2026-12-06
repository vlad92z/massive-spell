import { Link } from 'react-router-dom';
import { AdventureShell } from './AdventureShell';

// Fixed Stage 0 fixture. The match model will supply this view in later stages.
const fixture = {
  rows: 4,
  columns: 4,
  player: { name: 'Arcane Apprentice', health: 75, hand: ['Cinder', 'Sprout'] },
  opponent: { name: 'Goblin', health: 18, handSize: 2 },
};

export function CombatPreview() {
  return (
    <AdventureShell>
      <main className="flex h-full flex-col gap-6 p-8 text-[#fff8d8]">
        <header className="flex items-center justify-between gap-4">
          <h1 className="font-pixel text-2xl">Combat Preview</h1>
          <Link to="/solo" replace className="pixel-button pixel-button--utility pixel-button--compact w-auto">
            Back to Adventure
          </Link>
        </header>
        <div className="flex justify-between gap-8">
          <section aria-label="Player">
            <h2 className="font-pixel">{fixture.player.name}</h2>
            <p>{fixture.player.health} HP</p>
          </section>
          <section aria-label="Opponent" className="text-right">
            <h2 className="font-pixel">{fixture.opponent.name}</h2>
            <p>{fixture.opponent.health} HP · {fixture.opponent.handSize} cards in hand</p>
          </section>
        </div>
        <table aria-label="Shared board" className="mx-auto table-fixed border-separate border-spacing-2">
          <tbody>
            {Array.from({ length: fixture.rows }, (_, row) => (
              <tr key={row}>
                {Array.from({ length: fixture.columns }, (_, column) => (
                  <td key={column} aria-label="Empty square" className="size-16 border border-[#7c735a] bg-black/30" />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <ul aria-label="Player hand" className="flex justify-center gap-4">
          {fixture.player.hand.map((card) => <li key={card} className="pixel-panel px-5 py-3">{card}</li>)}
        </ul>
      </main>
    </AdventureShell>
  );
}
