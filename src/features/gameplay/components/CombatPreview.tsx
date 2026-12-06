import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from 'zustand';
import type { CombatCatalog } from '../../../types/sharedCombat';
import { createCombatPreviewStore, PREVIEW_COMBAT_CATALOG } from '../../../state/stores/combatPreviewStore';
import { getBoardPower, getLegalPlacementPositions } from '../../../utils/sharedCombat';
import { AdventureShell } from './AdventureShell';

const cardDefinitions: CombatCatalog['cards'] = PREVIEW_COMBAT_CATALOG.cards;

export function CombatPreview() {
  const [store] = useState(createCombatPreviewStore);
  const match = useStore(store, (state) => state.match);
  const placeCard = useStore(store, (state) => state.placeCard);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const { player, opponent } = match.sides;
  const legalPositions = selectedCardId ? getLegalPlacementPositions(match, 'player', selectedCardId) : [];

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
            <h2 className="font-pixel">{player.name}</h2>
            <p>{player.health} HP · {getBoardPower(match, 'player')} Board Power</p>
          </section>
          <section aria-label="Opponent" className="text-right">
            <h2 className="font-pixel">{opponent.name}</h2>
            <p>{opponent.health} HP · {getBoardPower(match, 'opponent')} Board Power · {opponent.hand.length} cards in hand</p>
          </section>
        </div>
        <table aria-label="Shared board" className="mx-auto table-fixed border-separate border-spacing-2">
          <tbody>
            {match.board.map((cells, row) => (
              <tr key={row}>
                {cells.map((cell, column) => {
                  const legal = legalPositions.some((position) => position.row === row && position.column === column);
                  return (
                    <td key={column} aria-label={cell ? undefined : 'Empty square'} className="size-24 border border-[#7c735a] bg-black/30 text-center">
                      {cell && (
                        <span className="block px-1 text-xs">
                          {cardDefinitions[match.cards[cell.cardId].definitionId].name} · {cell.power} Power
                          {cell.shield > 0 && <> · {cell.shield} Shield</>}
                        </span>
                      )}
                      {legal && selectedCardId && (
                        <button
                          type="button"
                          className="pixel-button pixel-button--utility h-full w-full"
                          aria-label={`Place at row ${row + 1}, column ${column + 1}`}
                          onClick={() => {
                            placeCard({ seat: 'player', cardId: selectedCardId, position: { row, column } });
                            setSelectedCardId(null);
                          }}
                        >
                          +
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <ul aria-label="Player hand" className="flex justify-center gap-4">
          {player.hand.map((cardId) => {
            const card = cardDefinitions[match.cards[cardId].definitionId];
            return (
              <li key={cardId}>
                <button
                  type="button"
                  className="pixel-button pixel-button--utility px-5 py-3"
                  data-active={selectedCardId === cardId || undefined}
                  aria-pressed={selectedCardId === cardId}
                  onClick={() => setSelectedCardId((current) => current === cardId ? null : cardId)}
                >
                  {card.name} · {card.power} Power
                </button>
              </li>
            );
          })}
        </ul>
      </main>
    </AdventureShell>
  );
}
