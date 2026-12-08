import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import wizardImage from '../../../assets/combat/portraits/wizard.png';
import goblinImage from '../../../assets/combat/portraits/goblin.png';
import type { BoardPosition, CombatCardDefinition, CombatCatalog, MatchCommand, PlacedCard, SharedMatch } from '../../../types/sharedCombat';
import { MONSTER_CATALOG } from '../../../utils/monsterCatalog';
import { STARTER_CARD_MEDIA, SHARED_COMBAT_CATALOG } from '../../../utils/sharedCombatCatalog';
import { canDrawMatchCard, DRAW_FOCUS_COST, getBoardPower, getBoardShield, getLegalPlacementPositions, PLAY_FOCUS_COST } from '../../../utils/sharedCombat';
import { getPendingTargetPositions } from '../../../utils/sharedCombatEffects';
import { useEnemyAttackSound } from '../../../hooks/useEnemyAttackSound';
import { useShieldSound } from '../../../hooks/useShieldSound';
import { useRuneSound } from '../../../hooks/useRuneSound';
import { CombatantPanel } from './CombatantPanel';
import { CombatLogControl } from './CombatLog';
import { CombatStatBadge } from './CombatStatBadge';
import { EndTurnControl } from './EndTurnControl';
import { getHandCardRotation } from './Player/handCardLayout';
import { RuneTargetMessage } from './RuneTargetMessage';
import { SharedRuneCard } from './SharedRuneCard';
import { RUNE_FADE_MS, type CombatBoardMotion } from './combatBoardMotion';
import './SharedCombatView.css';

const cardDefinitions: CombatCatalog['cards'] = SHARED_COMBAT_CATALOG.cards;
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

function BoardRune({ card, cell, isPlayerCard, animation, decorative = false }: {
  card: CombatCardDefinition;
  cell: PlacedCard;
  isPlayerCard: boolean;
  animation?: string;
  decorative?: boolean;
}) {
  return (
    <div aria-hidden={decorative || undefined} style={{ animation }}
      className="combat-board__rune" data-owner={isPlayerCard ? 'player' : 'opponent'}>
      <img src={cardArt[card.id].cardImageSrc} alt={decorative ? '' : card.name} className="block size-full object-cover [image-rendering:pixelated]" />
      <div aria-hidden="true" className="combat-board__rune-stats">
        <CombatStatBadge stat="power" value={cell.power} />
        {cell.shield > 0 && <CombatStatBadge stat="shield" value={cell.shield} />}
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
  const drawHintId = useId();
  const turnControlRef = useRef<HTMLDivElement>(null);
  const restoreTurnFocus = useRef(match.activeSeat === 'opponent');
  const playedLogEntries = useRef(match.combatLog.length);
  const playAttackSound = useEnemyAttackSound();
  const playShieldSound = useShieldSound();
  const playRuneSound = useRuneSound();
  const { player, opponent } = match.sides;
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
  const monster = Object.values(MONSTER_CATALOG).find(({ name }) => name === opponent.name);
  const opponentImage = monster?.id === 'goblin' ? goblinImage : monster?.imageSrc;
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
    (firstCard ?? (drawButton && !drawButton.disabled ? drawButton : endTurn))?.focus({ preventScroll: true });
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
    <main className="combat-screen" style={{ '--board-columns': match.rules.columns } as CSSProperties}>
      <header className="combat-toolbar">
        {actions}
        <CombatLogControl match={match} catalog={SHARED_COMBAT_CATALOG} disabled={pendingTarget !== null} />
      </header>
      {match.result && (
        <p role="status" className="text-center font-pixel">
          {resultText}{match.result.reason === 'timeout' && ' · Round limit reached'}
        </p>
      )}
      {pendingTarget ? (
        <RuneTargetMessage className="self-center px-4 py-2">Select {remainingTargets} {remainingTargets === 1 ? 'rune' : 'runes'} to {boardAction.toLowerCase()}.</RuneTargetMessage>
      ) : currentCard && legalPositions.length === 0 && (
        <RuneTargetMessage className="self-center px-4 py-2">{currentCard.consume ? 'No eligible Consume targets.' : 'The board is full.'}</RuneTargetMessage>
      )}
      <div className="combat-field">
        <CombatantPanel label="Player" side={player} image={wizardImage} portraitFillsFrame
          power={getBoardPower(match, 'player')} shield={getBoardShield(match, 'player')} />
        <table ref={boardRef} aria-label="Shared board" onKeyDown={keepTargetFocus} className="combat-board combat-metal-frame">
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
                    ? `${isPlayerCard ? 'Player' : 'Opponent'} rune, ${card.name}, ${cell.power} Power${cell.shield > 0 ? `, ${cell.shield} Shield` : ''}`
                    : 'Empty square';
                  return (
                    <td key={column} aria-label={label} className="p-0">
                      <div className="combat-board__socket">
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
                            className="combat-board__target"
                            aria-label={`${boardAction} at row ${row + 1}, column ${column + 1}`}
                            onKeyDown={(event) => moveBoardFocus(event, row, column)}
                            onClick={() => chooseSquare({ row, column })}
                          >
                            <span>{boardAction}</span>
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
        <CombatantPanel label="Opponent" side={opponent} image={opponentImage} portraitFillsFrame={monster?.id === 'goblin'}
          power={getBoardPower(match, 'opponent')} shield={getBoardShield(match, 'opponent')}>
          <p aria-live="polite" className="combatant-panel__hand">{opponent.hand.length} {opponent.hand.length === 1 ? 'rune' : 'runes'} in hand{opponentDrew ? ' · Drew a rune' : ''}</p>
        </CombatantPanel>
      </div>
      <footer className="combat-footer">
        <ul ref={handRef} aria-label="Player hand" className="combat-hand">
          {player.hand.map((cardId, index) => {
            const card = cardDefinitions[match.cards[cardId].definitionId];
            const isSelected = selectedCardId === cardId;
            return (
              <li key={cardId}
                data-selected={isSelected || undefined}
                style={{ transform: `rotate(${getHandCardRotation(player.hand.length, index)}deg)` }}>
                <SharedRuneCard
                  card={card}
                  size="hand"
                  disabled={!canPlay}
                  isSelected={isSelected}
                  onClick={() => setSelectedCardId((current) => current === cardId ? null : cardId)}
                />
              </li>
            );
          })}
        </ul>
        <div className="combat-actions">
          {!match.result && (
            <>
              <button ref={drawRef} type="button" disabled={!canDraw} onClick={drawCard}
                aria-describedby={handIsFull ? drawHintId : undefined}
                className="combat-button combat-button--draw">
                DRAW <CombatStatBadge stat="focus" value={DRAW_FOCUS_COST} />
              </button>
              {handIsFull && <p id={drawHintId} className="text-right text-xs leading-tight">Draw goes to discard</p>}
              <div ref={turnControlRef}>
                <EndTurnControl
                  buttonClassName="combat-button combat-button--end-turn"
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
