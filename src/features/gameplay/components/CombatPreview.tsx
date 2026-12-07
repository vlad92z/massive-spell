import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from 'zustand';
import type { BoardPosition, CombatCatalog, SharedMatch } from '../../../types/sharedCombat';
import { createCombatPreviewStore, PREVIEW_MATCHUPS, type PreviewMatchup } from '../../../state/stores/combatPreviewStore';
import { describeSharedCombatCard } from '../../../utils/sharedCombatCardDescriptions';
import { STARTER_CARD_MEDIA, SHARED_COMBAT_CATALOG } from '../../../utils/sharedCombatCatalog';
import { getBoardPower, getLegalPlacementPositions } from '../../../utils/sharedCombat';
import { getPendingTargetPositions } from '../../../utils/sharedCombatEffects';
import { useEnemyAttackSound } from '../../../hooks/useEnemyAttackSound';
import { useShieldSound } from '../../../hooks/useShieldSound';
import { useRuneSound } from '../../../hooks/useRuneSound';
import { CombatLog } from './CombatLog';
import { EndTurnControl } from './EndTurnButton';
import { CardView } from './Player/CardView';
import { RuneTargetMessage } from './RuneTargetPrompt';

const cardDefinitions: CombatCatalog['cards'] = SHARED_COMBAT_CATALOG.cards;
const playerCardBorder = 'border-[#65baff]';
const opponentCardBorder = 'border-[#ffa45e]';
const boardStatBadge = 'flex min-w-6 items-center justify-center gap-0.5 rounded-sm bg-[#141313]/95 px-1 py-0.5 font-pixel text-xs leading-none';
const cardArt: Record<string, (typeof STARTER_CARD_MEDIA)[keyof typeof STARTER_CARD_MEDIA]> = STARTER_CARD_MEDIA;

const arrowOffsets: Record<string, readonly [number, number]> = {
  ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
};

function moveBoardFocus(event: KeyboardEvent<HTMLButtonElement>, row: number, column: number) {
  const offset = arrowOffsets[event.key];
  if (!offset) return;
  event.preventDefault();
  const [rowOffset, columnOffset] = offset;
  const table = event.currentTarget.closest('table');
  let targetRow = row + rowOffset;
  let targetColumn = column + columnOffset;
  while (table?.rows[targetRow]?.cells[targetColumn]) {
    const button = table.rows[targetRow].cells[targetColumn].querySelector('button');
    if (button) {
      button.focus();
      return;
    }
    targetRow += rowOffset;
    targetColumn += columnOffset;
  }
}

export function CombatPreview({ initialStore, onNewDraft, onMatchEnded }: {
  initialStore?: ReturnType<typeof createCombatPreviewStore>;
  onNewDraft?: () => void;
  onMatchEnded?: (match: SharedMatch) => void;
}) {
  const [matchup, setMatchup] = useState<PreviewMatchup>('fire-frost');
  const [store, setStore] = useState(() => initialStore ?? createCombatPreviewStore());
  const match = useStore(store, (state) => state.match);
  const dispatch = useStore(store, (state) => state.dispatch);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const boardRef = useRef<HTMLTableElement>(null);
  const turnControlRef = useRef<HTMLDivElement>(null);
  const playedLogEntries = useRef(match.combatLog.length);
  const playAttackSound = useEnemyAttackSound();
  const playShieldSound = useShieldSound();
  const playRuneSound = useRuneSound();
  const { player, opponent } = match.sides;
  const disciplineNames = (ids: readonly string[]) => ids.map((id) => SHARED_COMBAT_CATALOG.disciplines.find((entry) => entry.id === id)?.name ?? id).join(' · ');
  const pendingTarget = match.pendingTarget;
  const currentCard = selectedCardId ? cardDefinitions[match.cards[selectedCardId].definitionId] : null;
  const legalPositions = pendingTarget
    ? getPendingTargetPositions(match, SHARED_COMBAT_CATALOG)
    : selectedCardId ? getLegalPlacementPositions(match, 'player', selectedCardId, SHARED_COMBAT_CATALOG) : [];
  const boardAction = pendingTarget ? (pendingTarget.kind === 'return' ? 'Return' : 'Destroy') : currentCard?.consume ? 'Consume' : 'Place';
  const remainingTargets = pendingTarget?.kind === 'destroy' ? Math.min(pendingTarget.remaining, legalPositions.length) : 1;
  const round = Math.ceil((match.completedTurns + (match.result ? 0 : 1)) / 2);
  const resultText = match.result?.winner === 'player' ? 'Victory' : match.result?.winner === 'opponent' ? 'Defeat' : 'Draw';

  useEffect(() => {
    if (selectedCardId || pendingTarget) boardRef.current?.querySelector('button')?.focus();
  }, [selectedCardId, pendingTarget]);

  useEffect(() => {
    if (match.result) onMatchEnded?.(match);
  }, [match, onMatchEnded]);

  function startMatch(next: PreviewMatchup) {
    playedLogEntries.current = 0;
    setSelectedCardId(null);
    setMatchup(next);
    setStore(createCombatPreviewStore(next));
  }

  function chooseSquare(position: BoardPosition) {
    if (pendingTarget) dispatch({ type: 'select-target', seat: 'player', position });
    else if (selectedCardId) dispatch({ type: 'place-card', seat: 'player', cardId: selectedCardId, position });
    setSelectedCardId(null);
    if (!store.getState().match.pendingTarget) turnControlRef.current?.querySelector('button')?.focus();
  }

  useEffect(() => {
    const newEntries = match.combatLog.slice(playedLogEntries.current);
    playedLogEntries.current = match.combatLog.length;
    for (const { events } of newEntries) {
      if (events.some((event) => event.type === 'health-damaged')) playAttackSound();
      else if (events.some((event) => event.type === 'shield-absorbed')) playShieldSound();

      for (const event of events) {
        if (event.type === 'card-played') {
          playRuneSound(cardArt[match.cards[event.cardId].definitionId].spellSound);
        }
        if (event.type === 'shield-absorbed' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const { row, column } = event.position;
          boardRef.current?.rows[row]?.cells[column]?.animate?.(
            [{ filter: 'brightness(1.8)', outline: '3px solid #9ed9f5' }, { filter: 'brightness(1)', outline: '3px solid transparent' }],
            380,
          );
        }
      }
    }
  }, [match.cards, match.combatLog, playAttackSound, playRuneSound, playShieldSound]);

  return (
    <main className="flex h-full flex-col gap-3 px-8 py-6 text-[#fff8d8]">
      <header className="flex items-center justify-between gap-4">
        <h1 className="font-pixel text-2xl">Combat Preview</h1>
        {!initialStore && <label className="flex items-center gap-2 text-sm">
          Matchup
          <select value={matchup} onChange={(event) => startMatch(event.currentTarget.value as PreviewMatchup)}
            className="border border-[#7c735a] bg-[#202827] px-2 py-1">
            {Object.entries(PREVIEW_MATCHUPS).map(([id, option]) => <option key={id} value={id}>{option.label}</option>)}
          </select>
        </label>}
        <Link to="/solo" replace className="pixel-button pixel-button--utility pixel-button--compact w-auto">
          Back to Adventure
        </Link>
      </header>
      <p role="status" className="font-pixel text-center">
        {match.result
          ? `${resultText}${match.result.reason === 'timeout' ? ' · Round limit reached' : ''}`
          : `Round ${round} / ${match.rules.roundLimit} · ${match.sides[match.activeSeat].name}’s turn`}
      </p>
      <div className="flex justify-between gap-8">
        <section aria-label="Player" className="pixel-panel px-4 py-3">
          <h2 className="font-pixel">{player.name}</h2>
          {initialStore && <p className="text-sm">{disciplineNames(player.draftedDisciplines)}</p>}
          <p>{player.health} HP · {getBoardPower(match, 'player')} Board Power</p>
        </section>
        <section aria-label="Opponent" className="pixel-panel px-4 py-3 text-right">
          <h2 className="font-pixel">{opponent.name}</h2>
          {initialStore && <p className="text-sm">{disciplineNames(opponent.draftedDisciplines)}</p>}
          <p>{opponent.health} HP · {getBoardPower(match, 'opponent')} Board Power · {opponent.hand.length} cards in hand</p>
        </section>
      </div>
      {pendingTarget ? (
        <RuneTargetMessage className="self-center px-4 py-2">Select {remainingTargets} {remainingTargets === 1 ? 'card' : 'cards'} to {boardAction.toLowerCase()}.</RuneTargetMessage>
      ) : currentCard && legalPositions.length === 0 && (
        <RuneTargetMessage className="self-center px-4 py-2">{currentCard.consume ? 'No eligible Consume targets.' : 'The board is full.'}</RuneTargetMessage>
      )}
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-5">
        <table ref={boardRef} aria-label="Shared board" className="col-start-2 table-fixed border-separate border-spacing-1.5">
          <tbody>
            {match.board.map((cells, row) => (
              <tr key={row}>
                {cells.map((cell, column) => {
                  const legal = legalPositions.some((position) => position.row === row && position.column === column);
                  const instance = cell ? match.cards[cell.cardId] : null;
                  const card = instance ? cardDefinitions[instance.definitionId] : null;
                  const isPlayerCard = instance?.owner === 'player';
                  const label = card && cell
                    ? `${isPlayerCard ? 'Player' : 'Opponent'} card, ${card.name}, ${cell.power} Power${cell.shield > 0 ? `, ${cell.shield} Shield` : ''}`
                    : 'Empty square';
                  return (
                    <td key={column} aria-label={label} className="p-0">
                      <div className={`relative size-20 border-[3px] ${card ? (isPlayerCard ? playerCardBorder : opponentCardBorder) : 'border-[#7c735a] bg-black/30'}`}>
                        {card && cell && (
                          <>
                            <img src={cardArt[card.id].cardImageSrc} alt={card.name} className="block size-full object-cover [image-rendering:pixelated]" />
                            <div aria-hidden="true" className="absolute inset-x-1 bottom-1 flex items-end justify-between gap-0.5">
                              <span className={`${boardStatBadge} text-[#f2c14e]`}><span className="text-[8px]">P</span>{cell.power}</span>
                              {cell.shield > 0 && (
                                <span className={`${boardStatBadge} text-[#9ed9f5]`}><span className="text-[8px]">S</span>{cell.shield}</span>
                              )}
                            </div>
                          </>
                        )}
                        {legal && (
                          <button
                            type="button"
                            className="absolute inset-0 grid cursor-pointer place-items-center border-2 border-[#f2c14e] bg-black/20 p-0 focus-visible:outline-4 focus-visible:outline-white"
                            aria-label={`${boardAction} at row ${row + 1}, column ${column + 1}`}
                            onKeyDown={(event) => moveBoardFocus(event, row, column)}
                            onClick={() => chooseSquare({ row, column })}
                          >
                            <span className="bg-black/80 px-1 py-1 text-[10px] font-bold text-[#fff8d8]">{boardAction}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <CombatLog match={match} catalog={SHARED_COMBAT_CATALOG} />
      </div>
      <ul aria-label="Player hand" className="flex min-h-54 justify-center gap-4">
        {player.hand.map((cardId) => {
          const card = cardDefinitions[match.cards[cardId].definitionId];
          const art = cardArt[card.id];
          return (
            <li key={cardId}>
              <CardView
                title={card.name}
                imageSrc={art.cardImageSrc}
                runeTypes={[...art.runeTypes]}
                description={describeSharedCombatCard(card)}
                size="compact"
                className={playerCardBorder}
                disabled={match.result !== null || pendingTarget !== null}
                isSelected={selectedCardId === cardId}
                onClick={() => setSelectedCardId((current) => current === cardId ? null : cardId)}
              />
            </li>
          );
        })}
      </ul>
      <div ref={turnControlRef} className="flex justify-center">
        {match.result ? !onMatchEnded && (
          <button type="button" className="pixel-button pixel-button--utility" onClick={onNewDraft ?? (() => startMatch(matchup))}>
            Play Again
          </button>
        ) : (
          <EndTurnControl
            disabled={match.activeSeat !== 'player' || pendingTarget !== null}
            onClick={() => {
              setSelectedCardId(null);
              dispatch({ type: 'end-turn', seat: 'player' });
            }}
          />
        )}
      </div>
    </main>
  );
}
