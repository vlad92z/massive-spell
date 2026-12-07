import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import wizardImage from '../../../assets/enemies/wizard.png';
import type { BoardPosition, CombatCardDefinition, CombatCatalog, MatchCommand, PlacedCard, SharedMatch } from '../../../types/sharedCombat';
import { MONSTER_CATALOG } from '../../../utils/monsterCatalog';
import { describeSharedCombatCard } from '../../../utils/sharedCombatCardDescriptions';
import { STARTER_CARD_MEDIA, SHARED_COMBAT_CATALOG } from '../../../utils/sharedCombatCatalog';
import { canDrawMatchCard, DRAW_FOCUS_COST, getBoardPower, getLegalPlacementPositions, PLAY_FOCUS_COST } from '../../../utils/sharedCombat';
import { getPendingTargetPositions } from '../../../utils/sharedCombatEffects';
import { useEnemyAttackSound } from '../../../hooks/useEnemyAttackSound';
import { useShieldSound } from '../../../hooks/useShieldSound';
import { useRuneSound } from '../../../hooks/useRuneSound';
import { CombatLogControl } from './CombatLog';
import { EndTurnControl } from './EndTurnControl';
import { CardView } from './Player/CardView';
import { getHandCardRotation } from './Player/handCardLayout';
import { RuneTargetMessage } from './RuneTargetMessage';
import { RUNE_FADE_MS, type CombatBoardMotion } from './combatBoardMotion';

const cardDefinitions: CombatCatalog['cards'] = SHARED_COMBAT_CATALOG.cards;
const playerCardBorder = 'border-[#65baff]';
const opponentCardBorder = 'border-[#ffa45e]';
const boardStatBadge = 'flex min-w-6 items-center justify-center gap-0.5 rounded-sm bg-[#141313]/95 px-1 py-0.5 font-pixel text-xs leading-none';
const cardArt: Record<string, (typeof STARTER_CARD_MEDIA)[keyof typeof STARTER_CARD_MEDIA]> = STARTER_CARD_MEDIA;
const portraitClass = 'size-10 shrink-0 object-contain [image-rendering:pixelated] sm:size-14';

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

function BoardRune({ card, cell, isPlayerCard, animation, decorative = false }: {
  card: CombatCardDefinition;
  cell: PlacedCard;
  isPlayerCard: boolean;
  animation?: string;
  decorative?: boolean;
}) {
  return (
    <div aria-hidden={decorative || undefined} style={{ animation }}
      className={`pointer-events-none absolute inset-0 border-[3px] ${isPlayerCard ? playerCardBorder : opponentCardBorder}`}>
      <img src={cardArt[card.id].cardImageSrc} alt={decorative ? '' : card.name} className="block size-full object-cover [image-rendering:pixelated]" />
      <div aria-hidden="true" className="absolute inset-x-1 bottom-1 flex items-end justify-between gap-0.5">
        <span className={`${boardStatBadge} text-[#f2c14e]`}><span className="text-[8px]">P</span>{cell.power}</span>
        {cell.shield > 0 && (
          <span className={`${boardStatBadge} text-[#9ed9f5]`}><span className="text-[8px]">S</span>{cell.shield}</span>
        )}
      </div>
    </div>
  );
}

export function SharedCombatView({ match, dispatch, actions, boardMotion }: {
  match: SharedMatch;
  dispatch: (command: MatchCommand) => SharedMatch | null;
  actions?: ReactNode;
  boardMotion?: CombatBoardMotion | null;
}) {
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const boardRef = useRef<HTMLTableElement>(null);
  const handRef = useRef<HTMLUListElement>(null);
  const drawRef = useRef<HTMLButtonElement>(null);
  const turnControlRef = useRef<HTMLDivElement>(null);
  const restoreTurnFocus = useRef(match.activeSeat === 'opponent');
  const playedLogEntries = useRef(match.combatLog.length);
  const playAttackSound = useEnemyAttackSound();
  const playShieldSound = useShieldSound();
  const playRuneSound = useRuneSound();
  const { player, opponent } = match.sides;
  const disciplineNames = (ids: readonly string[]) => ids.map((id) => SHARED_COMBAT_CATALOG.disciplines.find((entry) => entry.id === id)?.name ?? id).join(' · ');
  const pendingTarget = match.pendingTarget?.seat === 'player' ? match.pendingTarget : null;
  const canEndTurn = !boardMotion && match.activeSeat === 'player' && !match.result && !pendingTarget;
  const canDraw = !boardMotion && canDrawMatchCard(match, 'player');
  const canPlay = canEndTurn && player.focus >= PLAY_FOCUS_COST;
  const handIsFull = player.hand.length >= match.rules.handLimit;
  const currentCard = selectedCardId ? cardDefinitions[match.cards[selectedCardId].definitionId] : null;
  const legalPositions = pendingTarget
    ? getPendingTargetPositions(match, SHARED_COMBAT_CATALOG)
    : selectedCardId ? getLegalPlacementPositions(match, 'player', selectedCardId, SHARED_COMBAT_CATALOG) : [];
  const boardAction = pendingTarget ? (pendingTarget.kind === 'return' ? 'Return' : 'Destroy') : currentCard?.consume ? 'Consume' : 'Place';
  const remainingTargets = pendingTarget?.kind === 'destroy' ? Math.min(pendingTarget.remaining, legalPositions.length) : 1;
  const resultText = match.result?.winner === 'player' ? 'Victory' : match.result?.winner === 'opponent' ? 'Defeat' : 'Draw';
  const opponentImage = Object.values(MONSTER_CATALOG).find(({ name }) => name === opponent.name)?.imageSrc;
  const latestAction = match.combatLog.at(-1);
  const opponentDrew = match.activeSeat === 'opponent' && latestAction?.seat === 'opponent' && latestAction.action === 'draw-card';

  useEffect(() => {
    if (boardMotion) return;
    if (selectedCardId || pendingTarget) {
      boardRef.current?.querySelector('button')?.focus();
    } else if (restoreTurnFocus.current && canEndTurn) {
      restoreTurnFocus.current = false;
      turnControlRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    }
  }, [boardMotion, canEndTurn, selectedCardId, pendingTarget]);

  useEffect(() => {
    if (boardRef.current?.querySelector('button')) return;
    const firstCard = handRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    const drawButton = drawRef.current;
    const endTurn = turnControlRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    (firstCard ?? (drawButton && !drawButton.disabled ? drawButton : endTurn))?.focus();
  }, []);

  function drawCard() {
    setSelectedCardId(null);
    const next = dispatch({ type: 'draw-card', seat: 'player' });
    if (next && !canDrawMatchCard(next, 'player')) {
      turnControlRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    }
  }

  function chooseSquare(position: BoardPosition) {
    const next = pendingTarget ? dispatch({ type: 'select-target', seat: 'player', position })
      : selectedCardId ? dispatch({ type: 'place-card', seat: 'player', cardId: selectedCardId, position }) : null;
    restoreTurnFocus.current = !!next && !next.pendingTarget && !next.result;
    setSelectedCardId(null);
  }

  function keepTargetFocus(event: KeyboardEvent<HTMLTableElement>) {
    if (event.key !== 'Tab' || !pendingTarget) return;
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button');
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (document.activeElement === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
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
    <main className="flex min-h-dvh flex-col gap-2 px-3 pb-5 pt-4 text-[#fff8d8] sm:px-6">
      <header className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-x-3 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="col-start-1 row-start-1 flex flex-wrap items-start gap-2">
          {actions}
          <CombatLogControl match={match} catalog={SHARED_COMBAT_CATALOG} disabled={pendingTarget !== null} />
        </div>
        <section aria-label="Opponent" className="pixel-panel col-start-2 row-start-1 flex max-w-64 items-center gap-2 justify-self-end px-3 py-2 text-right text-sm">
          <div>
            <h2 className="font-pixel text-base leading-tight">{opponent.name}</h2>
            <p>{disciplineNames(opponent.draftedDisciplines)}</p>
            <p>{opponent.health} HP · {getBoardPower(match, 'opponent')} Board Power</p>
            <p aria-live="polite">{opponent.focus} Focus · {opponent.hand.length} cards in hand{opponentDrew ? ' · Drew a card' : ''}</p>
          </div>
          {opponentImage && <img src={opponentImage} alt="" className={portraitClass} />}
        </section>
      </header>
      {match.result && (
        <p role="status" className="text-center font-pixel">
          {resultText}{match.result.reason === 'timeout' && ' · Round limit reached'}
        </p>
      )}
      {pendingTarget ? (
        <RuneTargetMessage className="self-center px-4 py-2">Select {remainingTargets} {remainingTargets === 1 ? 'card' : 'cards'} to {boardAction.toLowerCase()}.</RuneTargetMessage>
      ) : currentCard && legalPositions.length === 0 && (
        <RuneTargetMessage className="self-center px-4 py-2">{currentCard.consume ? 'No eligible Consume targets.' : 'The board is full.'}</RuneTargetMessage>
      )}
      <div className="grid flex-1 place-items-center">
        <table ref={boardRef} aria-label="Shared board" onKeyDown={keepTargetFocus} className="table-fixed border-separate border-spacing-1">
          <tbody>
            {match.board.map((cells, row) => (
              <tr key={row}>
                {cells.map((cell, column) => {
                  const legal = !boardMotion && legalPositions.some((position) => position.row === row && position.column === column);
                  const instance = cell ? match.cards[cell.cardId] : null;
                  const card = instance ? cardDefinitions[instance.definitionId] : null;
                  const isPlayerCard = instance?.owner === 'player';
                  const placed = boardMotion?.placed;
                  const removed = boardMotion?.removed.filter(({ position }) => position.row === row && position.column === column);
                  const label = card && cell
                    ? `${isPlayerCard ? 'Player' : 'Opponent'} card, ${card.name}, ${cell.power} Power${cell.shield > 0 ? `, ${cell.shield} Shield` : ''}`
                    : 'Empty square';
                  return (
                    <td key={column} aria-label={label} className="p-0">
                      <div className="relative size-[clamp(3rem,18vw,5rem)] lg:size-[clamp(3rem,calc((100dvh-32rem)/4),5rem)]">
                        <div aria-hidden="true" className="absolute inset-0 border-[3px] border-[#7c735a] bg-black/30" />
                        {removed?.map((rune) => {
                          const delay = placed && rune.reason !== 'consume' ? RUNE_FADE_MS : 0;
                          const animation = rune.cardId === placed?.cardId
                            ? `rune-fade-in-out ${2 * RUNE_FADE_MS}ms ease both`
                            : `rune-fade-out ${RUNE_FADE_MS}ms ease ${delay}ms both`;
                          return <BoardRune key={rune.id} cell={rune} card={cardDefinitions[match.cards[rune.cardId].definitionId]}
                            isPlayerCard={rune.owner === 'player'} animation={animation} decorative />;
                        })}
                        {card && cell && (
                          <BoardRune key={cell.cardId} card={card} cell={cell} isPlayerCard={isPlayerCard}
                            animation={placed?.cardId === cell.cardId ? `rune-fade-in ${RUNE_FADE_MS}ms ease both` : undefined} />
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
      </div>
      <footer className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-2 lg:grid-cols-[minmax(12rem,1fr)_minmax(0,6fr)_minmax(12rem,1fr)]">
        <section aria-label="Player" className="pixel-panel col-start-1 row-start-2 flex max-w-64 items-center gap-2 justify-self-start px-3 py-2 text-sm lg:row-start-1">
          <img src={wizardImage} alt="" className={portraitClass} />
          <div>
            <h2 className="font-pixel text-base leading-tight">{player.name}</h2>
            <p>{disciplineNames(player.draftedDisciplines)}</p>
            <p>{player.health} HP · {getBoardPower(match, 'player')} Board Power</p>
            <p aria-live="polite">{player.focus} Focus</p>
          </div>
        </section>
        <ul ref={handRef} aria-label="Player hand"
          className="isolate col-span-2 row-start-1 flex min-h-83 min-w-0 justify-center-safe overflow-x-auto px-6 pb-5 pt-6 lg:col-span-1 lg:col-start-2">
          {player.hand.map((cardId, index) => {
            const card = cardDefinitions[match.cards[cardId].definitionId];
            const art = cardArt[card.id];
            const isSelected = selectedCardId === cardId;
            return (
              <li key={cardId} className="relative min-w-24 basis-48 not-first:-ml-3 last:min-w-48 last:shrink-0 data-[selected=true]:z-10 hover:z-20 focus-within:z-20"
                data-selected={isSelected || undefined}
                style={{ transform: `rotate(${getHandCardRotation(player.hand.length, index)}deg)` }}>
                <CardView
                  title={card.name}
                  imageSrc={art.cardImageSrc}
                  runeTypes={[...art.runeTypes]}
                  description={describeSharedCombatCard(card)}
                  size="hand"
                  disabled={!canPlay}
                  isSelected={isSelected}
                  onClick={() => setSelectedCardId((current) => current === cardId ? null : cardId)}
                />
              </li>
            );
          })}
        </ul>
        <div className="col-start-2 row-start-2 flex flex-col items-end gap-2 justify-self-end lg:col-start-3 lg:row-start-1">
          {!match.result && (
            <>
              <button ref={drawRef} type="button" disabled={!canDraw} onClick={drawCard}
                title={handIsFull ? 'Hand full. The drawn card goes to discard.' : undefined}
                className="pixel-button pixel-button--utility pixel-button--compact min-w-37.5 disabled:opacity-60">
                {handIsFull ? 'Draw to Discard' : 'Draw'} · {DRAW_FOCUS_COST} Focus
              </button>
              <div ref={turnControlRef}>
                <EndTurnControl
                  disabled={!canEndTurn}
                  onClick={() => {
                    restoreTurnFocus.current = true;
                    setSelectedCardId(null);
                    dispatch({ type: 'end-turn', seat: 'player' });
                  }}
                />
              </div>
            </>
          )}
        </div>
      </footer>
    </main>
  );
}
