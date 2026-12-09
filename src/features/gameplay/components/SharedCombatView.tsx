import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import type { BoardPosition, CombatCardDefinition, CombatCatalog, MatchCommand, MatchSeat, PlacedCard, SharedMatch } from '../../../types/sharedCombat';
import { MONSTER_CATALOG } from '../../../utils/monsterCatalog';
import { STARTER_CARD_MEDIA, SHARED_COMBAT_CATALOG } from '../../../utils/sharedCombatCatalog';
import { canDrawMatchCard, DRAW_FOCUS_COST, getBoardPower, getLegalPlacementPositions, PLAY_FOCUS_COST } from '../../../utils/sharedCombat';
import { getPendingTargetPositions } from '../../../utils/sharedCombatEffects';
import { useEnemyAttackSound } from '../../../hooks/useEnemyAttackSound';
import { useShieldSound } from '../../../hooks/useShieldSound';
import { useRuneSound } from '../../../hooks/useRuneSound';
import { CombatantPanel } from './CombatantPanel';
import { CombatHand } from './CombatHand';
import { CombatLogControl } from './CombatLog';
import { CombatStatBadge } from './CombatStatBadge';
import { EndTurnControl } from './EndTurnControl';
import { RuneTargetMessage } from './RuneTargetMessage';
import { SharedRuneCard } from './SharedRuneCard';
import { RUNE_FADE_MS, RUNE_TRAVEL_MS, type CombatBoardMotion, type GetHandArtworkPosition, type HandArtworkPosition } from './combatBoardMotion';
import './CombatScene.css';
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

function ElementalRune({ discipline, name, decorative }: { discipline: string; name: string; decorative: boolean }) {
  return (
    <div className={`board-element board-element--${discipline}`} role={decorative ? undefined : 'img'} aria-label={decorative ? undefined : name} aria-hidden={decorative || undefined}>
      <svg viewBox="0 0 100 100" aria-hidden="true" className="board-element__art">
        {discipline === 'frost' && <g className="board-element__pulse board-element__frost">
          <path d="M50 9 L72 34 L64 76 L50 91 L35 76 L28 34Z" fill="#8ce7ff" stroke="#d6faff" strokeWidth="2" />
          <path d="M50 9 L50 90 L35 76 L28 34Z" fill="#4ba9d0" /><path d="M50 9 L72 34 L50 46 L28 34Z" fill="#c4f6ff" /><path d="M50 46 L64 76 L50 90Z" fill="#65c9e9" />
          <path d="M22 19v12 M16 25h12 M78 61v10 M73 66h10" fill="none" stroke="#e0fcff" strokeWidth="2" />
        </g>}
        {discipline === 'wind' && <g className="board-element__spin board-element__wind" fill="none" strokeLinecap="round">
          <path d="M50 12 C72 12 88 26 88 45 C88 61 74 68 62 66 C52 64 50 55 55 50 C60 45 67 48 67 53" stroke="#d9f6ed" strokeWidth="5" />
          <path d="M49 88 C27 88 12 74 12 55 C12 39 26 32 38 34 C48 36 50 45 45 50 C40 55 33 52 33 47" stroke="#8bd6c9" strokeWidth="5" />
          <path d="M24 25 C35 16 45 19 50 23 M76 75 C65 84 55 81 50 77" stroke="#effff8" strokeWidth="2" />
        </g>}
        {discipline === 'void' && <g>
          <circle className="board-element__eclipse-halo" cx="50" cy="50" r="31" fill="none" stroke="#9451c3" strokeWidth="10" strokeDasharray="36 9 18 7" />
          <circle cx="50" cy="50" r="27" fill="#10091c" stroke="#c290e8" strokeWidth="2" />
          <path className="board-element__eclipse-wisp" d="M16 55 C18 25 43 11 66 19 M84 45 C82 75 57 89 34 81" fill="none" stroke="#be89e5" strokeWidth="4" strokeLinecap="round" opacity=".65" />
        </g>}
        {discipline === 'lightning' && <g>
          <circle className="board-element__pulse board-element__electric-orb" cx="50" cy="50" r="25" fill="#b3eaff" />
          <g className="board-element__bolts" fill="none" stroke="#e6ffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M49 22 L43 39 L53 38 L45 58 L59 47 L55 65 L68 50" /><path d="M31 31 L22 24 L26 39 L15 43 M72 32 L82 23 L78 39 L88 44 M31 69 L22 78 L36 75 L40 88 M69 69 L80 77 L67 76 L61 87" />
          </g>
        </g>}
        {discipline === 'life' && <g className="board-element__life board-element__pulse">
          <path d="M26 73 C17 43 37 19 78 16 C80 51 65 78 35 76Z" fill="#5ec75a" stroke="#bdf9a2" strokeWidth="2" />
          <path d="M19 84 C35 66 48 48 72 25 M43 59 L34 43 M52 49 L67 47 M59 40 L52 28" fill="none" stroke="#dbffb7" strokeWidth="3" strokeLinecap="round" />
          <circle cx="20" cy="33" r="2" fill="#d8ffbc" /><circle cx="80" cy="69" r="2" fill="#d8ffbc" />
        </g>}
      </svg>
    </div>
  );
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
      {card.disciplineId === 'fire' ? (
        <div className="board-fire" role={decorative ? undefined : 'img'} aria-label={decorative ? undefined : card.name} aria-hidden={decorative || undefined}>
          <svg className="board-fire__flames" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path className="board-fire__outer" d="M50 90 C27 91 12 78 13 59 C14 48 20 41 20 31 C25 35 27 40 28 44 C27 31 36 24 37 12 C44 20 45 28 45 34 C51 26 55 17 55 7 C66 19 67 29 65 38 C72 32 74 26 74 21 C85 32 82 43 86 49 C94 68 82 90 50 90Z" />
            <path className="board-fire__middle" d="M50 87 C31 88 21 77 22 62 C23 52 31 48 31 37 C39 45 37 51 40 56 C44 48 47 41 47 29 C57 38 57 46 56 52 C63 47 65 40 65 35 C75 45 73 52 77 58 C83 73 72 87 50 87Z" />
            <path className="board-fire__inner" d="M50 83 C37 84 30 77 31 67 C32 60 37 57 39 51 C42 58 41 63 45 65 C48 59 50 54 51 47 C58 54 57 61 61 65 C64 62 66 57 66 54 C73 64 73 69 72 73 C70 80 61 83 50 83Z" />
          </svg>
          <span className="board-fire__ember board-fire__ember--one" />
          <span className="board-fire__ember board-fire__ember--two" />
          <span className="board-fire__ember board-fire__ember--three" />
        </div>
      ) : ['frost', 'wind', 'void', 'lightning', 'life'].includes(card.disciplineId) ? (
        <ElementalRune discipline={card.disciplineId} name={card.name} decorative={decorative} />
      ) : (
        <img src={cardArt[card.id].cardImageSrc} alt={decorative ? '' : card.name} className="block size-full object-cover [image-rendering:pixelated]" />
      )}
      <div aria-hidden="true" className="combat-board__rune-stats">
        <CombatStatBadge stat="power" value={cell.power} />
      </div>
    </div>
  );
}

function artworkFrame({ left, top, width, height }: HandArtworkPosition) {
  return { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` };
}

export function SharedCombatView({ match, dispatch, actions, boardMotion, handArtworkRef }: {
  match: SharedMatch;
  dispatch: (command: MatchCommand) => SharedMatch | null;
  actions?: ReactNode;
  boardMotion?: CombatBoardMotion | null;
  handArtworkRef?: Ref<GetHandArtworkPosition>;
}) {
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [hoveredPosition, setHoveredPosition] = useState<BoardPosition | null>(null);
  const [focusedPosition, setFocusedPosition] = useState<BoardPosition | null>(null);
  const boardRef = useRef<HTMLTableElement>(null);
  const handRef = useRef<HTMLUListElement>(null);
  const opponentHandRef = useRef<HTMLUListElement>(null);
  const flyingArtwork = useRef<HTMLImageElement>(null);
  const drawRef = useRef<HTMLButtonElement>(null);
  const drawHintId = useId();
  const previewId = useId();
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
  const showDrawHint = !match.result && player.hand.length >= match.rules.handLimit;
  const currentCard = selectedCardId ? cardDefinitions[match.cards[selectedCardId].definitionId] : null;
  const canFocusRune = !selectedCardId && !pendingTarget;
  const previewPosition = hoveredPosition ?? (canFocusRune ? focusedPosition : null);
  const previewCell = previewPosition && match.board[previewPosition.row]?.[previewPosition.column];
  const previewCard = previewCell && cardDefinitions[match.cards[previewCell.cardId].definitionId];
  const legalPositions = pendingTarget
    ? getPendingTargetPositions(match, SHARED_COMBAT_CATALOG)
    : selectedCardId ? getLegalPlacementPositions(match, 'player', selectedCardId, SHARED_COMBAT_CATALOG) : [];
  const boardAction = pendingTarget ? (pendingTarget.kind === 'return' ? 'Return' : 'Destroy') : currentCard?.consume ? 'Consume' : 'Place';
  let statusMessage: string | null = null;
  if (match.result && !boardMotion) {
    const resultText = match.result.winner === 'player' ? 'Victory' : match.result.winner === 'opponent' ? 'Defeat' : 'Draw';
    statusMessage = `${resultText}${match.result.reason === 'timeout' ? ' · Round limit reached' : ''}`;
  } else if (pendingTarget) {
    const remainingTargets = pendingTarget.kind === 'destroy' ? Math.min(pendingTarget.remaining, legalPositions.length) : 1;
    statusMessage = `Select ${remainingTargets} ${remainingTargets === 1 ? 'rune' : 'runes'} to ${boardAction.toLowerCase()}.`;
  } else if (currentCard && legalPositions.length === 0) {
    statusMessage = 'No eligible target';
  }
  const monster = Object.values(MONSTER_CATALOG).find(({ name }) => name === opponent.name);
  const { attack, placed, origin, landingDelay = 0 } = boardMotion ?? {};

  useImperativeHandle(handArtworkRef, () => (seat, index) => {
    const hand = seat === 'player' ? handRef.current : opponentHandRef.current;
    const selector = seat === 'player' ? '.shared-rune-card__artwork' : '.shared-rune-card--back';
    const artwork = hand?.children[index]?.querySelector(selector)?.getBoundingClientRect();
    return artwork?.width && artwork.height ? artwork : undefined;
  }, []);

  useLayoutEffect(() => {
    const image = flyingArtwork.current;
    if (!placed || !origin || !image) return;
    const { row, column } = placed.position;
    const socket = boardRef.current?.rows[row]?.cells[column]?.querySelector('.combat-board__socket');
    if (!socket) return;
    const destination = (socket.querySelector('.combat-board__rune > img') ?? socket).getBoundingClientRect();
    const landing = artworkFrame(destination);
    const duration = RUNE_TRAVEL_MS + RUNE_FADE_MS;
    const animation = image.animate?.([
      { ...artworkFrame(origin), opacity: 1, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
      { ...landing, opacity: 1, offset: RUNE_TRAVEL_MS / duration },
      { ...landing, opacity: 0 },
    ], { duration, fill: 'both' });
    return () => animation?.cancel();
  }, [placed, origin]);

  function counterMotion(seat: MatchSeat) {
    if (attack?.attacker === seat) return { power: attack.power };
    if (attack?.defender === seat) return { health: attack.health, shield: attack.shield };
  }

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
      }
    }
  }, [match.cards, match.combatLog, playAttackSound, playRuneSound, playShieldSound]);

  return (
    <main className="combat-screen combat-screen--match" style={{
      '--board-columns': match.rules.columns, '--board-rows': match.rules.rows,
    } as CSSProperties}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        setHoveredPosition(null);
        setFocusedPosition(null);
      }}>
      <header className="combat-toolbar">
        {actions}
        <CombatLogControl match={match} catalog={SHARED_COMBAT_CATALOG} disabled={pendingTarget !== null} />
      </header>
      <div className="combat-field">
        <div className="combat-sidebar combat-player">
          <CombatantPanel label="Player" name={player.name} counterMotion={counterMotion('player')} stats={{
            health: player.health, power: getBoardPower(match, 'player'), focus: player.focus, shield: player.shield,
          }} />
          {!match.result && (
            <div className="combat-actions">
              <button ref={drawRef} type="button" disabled={!canDraw} onClick={drawCard}
                aria-describedby={showDrawHint ? drawHintId : undefined}
                className="combat-button combat-button--draw">
                DRAW <CombatStatBadge stat="focus" value={DRAW_FOCUS_COST} />
              </button>
              <div ref={turnControlRef}>
                <EndTurnControl
                  buttonClassName="combat-button combat-button--primary"
                  disabled={!canEndTurn}
                  onClick={() => {
                    restoreTurnFocus.current = true;
                    setSelectedCardId(null);
                    dispatch({ type: 'end-turn', seat: 'player' });
                  }}
                />
              </div>
            </div>
          )}
          {(statusMessage || showDrawHint) && (
            <div className="combat-messages">
              {statusMessage && <RuneTargetMessage className="px-2 py-1">{statusMessage}</RuneTargetMessage>}
              {showDrawHint && <p id={drawHintId} className="pixel-message-panel px-2 py-1 text-xs leading-tight">Draw goes to discard</p>}
            </div>
          )}
        </div>
        <table ref={boardRef} aria-label="Shared board" onKeyDown={keepTargetFocus} className="combat-board combat-metal-frame">
          <tbody>
            {match.board.map((cells, row) => (
              <tr key={row}>
                {cells.map((cell, column) => {
                  const legal = !boardMotion && legalPositions.some((position) => position.row === row && position.column === column);
                  const instance = cell ? match.cards[cell.cardId] : null;
                  const card = instance ? cardDefinitions[instance.definitionId] : null;
                  const isPlayerCard = instance?.owner === 'player';
                  const removed = boardMotion?.removed.filter(({ position }) => position.row === row && position.column === column);
                  const label = card && cell
                    ? `${isPlayerCard ? 'Player' : 'Opponent'} rune, ${card.name}, ${cell.power} Power`
                    : 'Empty square';
                  const position = { row, column };
                  return (
                    <td key={column} aria-label={label} className="p-0"
                      aria-describedby={previewCard && previewPosition?.row === row && previewPosition.column === column ? previewId : undefined}
                      tabIndex={card && canFocusRune ? 0 : undefined}
                      onMouseEnter={() => setHoveredPosition(card ? position : null)}
                      onMouseLeave={() => setHoveredPosition(null)}
                      onFocus={(event) => {
                        if (event.target === event.currentTarget && event.currentTarget.matches(':focus-visible')) {
                          setFocusedPosition(position);
                        }
                      }}
                      onBlur={() => setFocusedPosition(null)}>
                      <div className="combat-board__socket combat-slate-socket">
                        {removed?.map((rune) => {
                          const delay = placed ? landingDelay + (rune.reason === 'consume' ? 0 : RUNE_FADE_MS)
                            : attack && rune.index > attack.index ? attack.power.duration : 0;
                          const animation = rune.cardId === placed?.cardId
                            ? `rune-fade-in-out ${2 * RUNE_FADE_MS}ms ease ${landingDelay}ms both`
                            : `rune-fade-out ${RUNE_FADE_MS}ms ease ${delay}ms both`;
                          return <BoardRune key={rune.id} cell={rune} card={cardDefinitions[match.cards[rune.cardId].definitionId]}
                            isPlayerCard={rune.owner === 'player'} animation={animation} decorative />;
                        })}
                        {card && cell && (
                          <BoardRune key={cell.cardId} card={card} cell={cell} isPlayerCard={isPlayerCard}
                            animation={placed?.cardId === cell.cardId ? `rune-fade-in ${RUNE_FADE_MS}ms ease ${landingDelay}ms both` : undefined} />
                        )}
                        {legal && (
                          <button
                            type="button"
                            className="combat-board__target"
                            aria-label={`${boardAction} at row ${row + 1}, column ${column + 1}`}
                            onKeyDown={(event) => moveBoardFocus(event, row, column)}
                            onClick={() => chooseSquare(position)}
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
        <div className="combat-sidebar combat-opponent">
          <CombatantPanel label="Opponent" name={opponent.name} monster={monster} counterMotion={counterMotion('opponent')} stats={{
            health: opponent.health, power: getBoardPower(match, 'opponent'), focus: opponent.focus, shield: opponent.shield,
          }}>
            <p aria-live="polite" className="sr-only">{opponent.hand.length} {opponent.hand.length === 1 ? 'rune' : 'runes'} in hand</p>
            {previewCard && (
              <div className="combat-board-preview" id={previewId} role="tooltip">
                <SharedRuneCard card={previewCard} size="hand" />
              </div>
            )}
          </CombatantPanel>
          <CombatHand listRef={opponentHandRef} faceDown label="Opponent hand" cards={opponent.hand.map((id) => ({ id }))} />
        </div>
      </div>
      <footer>
        <CombatHand listRef={handRef} disabled={!canPlay} selectedId={selectedCardId}
          cards={player.hand.map((id) => ({ id, card: cardDefinitions[match.cards[id].definitionId] }))}
          onSelect={(id) => setSelectedCardId((current) => current === id ? null : id)} />
      </footer>
      {placed && origin && <img ref={flyingArtwork} className="combat-board__flying-artwork" aria-hidden="true" alt=""
        src={cardArt[match.cards[placed.cardId].definitionId].cardImageSrc} />}
    </main>
  );
}
