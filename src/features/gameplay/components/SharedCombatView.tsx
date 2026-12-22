import { useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type Ref } from 'react';
import type { BoardPosition, CombatCardDefinition, CombatCatalog, MatchCommand, MatchSeat, PlacedCard, SharedMatch } from '../../../types/sharedCombat';
import { MONSTER_CATALOG } from '../../../utils/monsterCatalog';
import { LINE_CONTROL_CATALOG, SHARED_COMBAT_CATALOG, STARTER_CARD_MEDIA } from '../../../utils/sharedCombatCatalog';
import { canDrawMatchCard, getBoardPower, getBoardShield, getLegalPlacementPositions, getLineControl, getPendingTargetPositions, mustPassTurn, PLAY_FOCUS_COST } from '../../../utils/sharedCombatQueries';
import { useClickSound } from '../../../hooks/useClickSound';
import { useEnemyAttackSound } from '../../../hooks/useEnemyAttackSound';
import { useShieldSound } from '../../../hooks/useShieldSound';
import { useRuneSound } from '../../../hooks/useRuneSound';
import type { CombatRequestState } from '../hooks/useGameSession';
import { CombatCounter } from './CombatCounter';
import { CombatantPanel } from './CombatantPanel';
import { CombatHand } from './CombatHand';
import { CombatLogControl } from './CombatLog';
import { CombatRequestNotice } from './CombatRequestNotice';
import { CombatStatBadge } from './CombatStatBadge';
import { CombatRuneArtwork } from './CombatRuneArtwork';
import { EndTurnControl } from './EndTurnControl';
import { FireFlare } from './FireFlare';
import { LightningArc } from './LightningArc';
import { RuneMist } from './RuneMist';
import { RuneTargetMessage } from './RuneTargetMessage';
import { RuneProjectile } from './RuneProjectile';
import { SharedRuneCard } from './SharedRuneCard';
import { RUNE_FADE_MS, RUNE_RETURN_MS, RUNE_TRAVEL_MS, type CombatBoardMotion, type GetHandCardBounds, type HandCardBounds, type ProjectileDiscipline, type RunePulse } from './combatBoardMotion';
import './CombatScene.css';
import './SharedCombatView.css';

const cardMedia: Readonly<Record<string, { spellSound: string }>> = STARTER_CARD_MEDIA;
const CARD_DRAG_THRESHOLD = 5;

interface CardDrag {
  cardId: string;
  pointerId: number;
  startX: number;
  startY: number;
  started: boolean;
}

const arrowOffsets: Record<string, readonly [number, number]> = {
  ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
};

function boardSquare(table: HTMLTableElement | null | undefined, { row, column }: BoardPosition) {
  return table?.querySelector<HTMLTableCellElement>(`td[data-row="${row}"][data-column="${column}"]`);
}

function moveBoardFocus(event: KeyboardEvent<HTMLButtonElement>, row: number, column: number) {
  const offset = arrowOffsets[event.key];
  if (!offset) return;
  event.preventDefault();
  const [rowOffset, columnOffset] = offset;
  const table = event.currentTarget.closest('table');
  let targetRow = row + rowOffset;
  let targetColumn = column + columnOffset;
  for (let square = boardSquare(table, { row: targetRow, column: targetColumn });
    square; square = boardSquare(table, { row: targetRow, column: targetColumn })) {
    const button = square.querySelector('button');
    if (button) {
      button.focus();
      return;
    }
    targetRow += rowOffset;
    targetColumn += columnOffset;
  }
}

function BoardRune({ card, cell, owner, animation, pulses, showShield, decorative = false }: {
  card: CombatCardDefinition;
  cell: PlacedCard;
  owner: MatchSeat;
  animation?: string;
  pulses?: readonly RunePulse[];
  showShield: boolean;
  decorative?: boolean;
}) {
  return (
    <div aria-hidden={decorative || undefined} style={{ animation }}
      className="combat-board__rune" data-owner={owner}>
      <CombatRuneArtwork cardId={card.id} owner={owner} label={decorative ? undefined : card.name} glow pulses={pulses} />
      <div aria-hidden="true" className="combat-board__rune-stats">
        <CombatCounter label="Power" value={cell.power} />
        {showShield && <CombatCounter label="Shield" value={cell.shield} />}
      </div>
    </div>
  );
}

function LineTotal({ label, totals, seat }: {
  label: string;
  totals: Readonly<Record<MatchSeat, number>>;
  seat: MatchSeat;
}) {
  const other = seat === 'player' ? 'opponent' : 'player';
  const leads = totals[seat] > totals[other];
  const owner = seat === 'player' ? 'Player' : 'Opponent';
  return <span className="combat-board__line-total" role="img" data-seat={seat} data-leading={leads || undefined}
    aria-label={`${label}, ${owner} ${totals[seat]} Power${leads ? ', controls this line' : ''}`}>
    {totals[seat]}
  </span>;
}

function artworkFrame({ left, top, width, height }: HandCardBounds) {
  return { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` };
}

function animateProjectile(element: HTMLElement, origin: HandCardBounds, destination: HandCardBounds, discipline: ProjectileDiscipline, delay = 0) {
  const startX = origin.left + origin.width / 2;
  const startY = origin.top + origin.height / 2;
  const endX = destination.left + destination.width / 2;
  const endY = destination.top + destination.height / 2;
  const angle = Math.atan2(endY - startY, endX - startX);
  const transform = (x: number, y: number, scale: number) =>
    `translate3d(calc(${x}px - 50%), calc(${y}px - 50%), 0) rotate(${angle}rad) scale(${scale})`;
  const wind = discipline === 'wind';
  const duration = RUNE_TRAVEL_MS + (wind ? RUNE_FADE_MS : 110);
  return element.animate?.([
    { transform: transform(startX, startY, 0.62), opacity: 0.85, easing: 'cubic-bezier(0.35, 0.1, 0.65, 1)' },
    { transform: transform(endX, endY, 1), opacity: 1, offset: RUNE_TRAVEL_MS / duration },
    { transform: transform(endX, endY, wind ? 1 : 1.45), opacity: wind ? 1 : 0 },
  ], { duration, delay, fill: 'both' });
}

function TargetProjectile({ motion, getSocket }: {
  motion: CombatBoardMotion['targetProjectiles'][number];
  getSocket: (position: BoardPosition) => Element | null | undefined;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const source = getSocket(motion.from)?.getBoundingClientRect();
    const destination = getSocket(motion.to)?.getBoundingClientRect();
    if (!ref.current || !source || !destination) return;
    const animation = animateProjectile(ref.current, source, destination, motion.discipline, motion.delay);
    return () => animation?.cancel();
  }, [getSocket, motion]);
  return <div ref={ref} className="combat-board__flying-artwork" data-projectile={motion.discipline} aria-hidden="true">
    <RuneProjectile discipline={motion.discipline} />
  </div>;
}

export function SharedCombatView({ match, dispatch, actions, boardMotion, handCardBoundsRef, request }: {
  match: SharedMatch;
  dispatch: (command: MatchCommand) => void;
  actions?: ReactNode;
  boardMotion?: CombatBoardMotion | null;
  handCardBoundsRef?: Ref<GetHandCardBounds>;
  request?: CombatRequestState;
}) {
  const [selection, setSelection] = useState<{ cardId: string; source: 'click' | 'drag' } | null>(null);
  const selectedCardId = selection?.cardId;
  const draggingCard = selection?.source === 'drag';
  const cardDrag = useRef<CardDrag | null>(null);
  const suppressDragClick = useRef(false);
  const [hoveredPosition, setHoveredPosition] = useState<BoardPosition | null>(null);
  const [focusedPosition, setFocusedPosition] = useState<BoardPosition | null>(null);
  const boardRef = useRef<HTMLTableElement>(null);
  const handRef = useRef<HTMLUListElement>(null);
  const opponentHandRef = useRef<HTMLUListElement>(null);
  const flyingArtwork = useRef<HTMLDivElement>(null);
  const drawRef = useRef<HTMLButtonElement>(null);
  const previewId = useId();
  const turnControlRef = useRef<HTMLDivElement>(null);
  const restoreTurnFocus = useRef(match.activeSeat === 'opponent');
  const restoreDrawFocus = useRef(false);
  const playedLogEntries = useRef(match.combatLog.length);
  const playClick = useClickSound();
  const playAttackSound = useEnemyAttackSound();
  const playShieldSound = useShieldSound();
  const playRuneSound = useRuneSound();
  const { player, opponent } = match.sides;
  const boardControl = match.lineControl ? getLineControl(match) : null;
  const catalog: CombatCatalog = boardControl ? LINE_CONTROL_CATALOG : SHARED_COMBAT_CATALOG;
  const cardDefinitions = catalog.cards;
  const passing = !!boardControl && mustPassTurn(match, 'player', catalog);
  const pendingTarget = match.pendingTarget?.seat === 'player' ? match.pendingTarget : null;
  const locked = !!request && request.status !== 'idle';
  const canEndTurn = !locked && !boardMotion && match.activeSeat === 'player' && !match.result && !pendingTarget;
  const canDraw = !locked && !boardMotion && canDrawMatchCard(match, 'player');
  const canPlay = canEndTurn && (boardControl ? !passing : player.focus >= PLAY_FOCUS_COST);
  const currentCard = selectedCardId ? cardDefinitions[match.cards[selectedCardId].definitionId] : null;
  const canFocusRune = !selectedCardId && !pendingTarget;
  const previewPosition = hoveredPosition ?? (canFocusRune ? focusedPosition : null);
  const previewCell = previewPosition && match.board[previewPosition.row]?.[previewPosition.column];
  const previewInstance = previewCell && match.cards[previewCell.cardId];
  const previewCard = previewInstance && cardDefinitions[previewInstance.definitionId];
  const legalPositions = pendingTarget
    ? getPendingTargetPositions(match, catalog)
    : selectedCardId ? getLegalPlacementPositions(match, 'player', selectedCardId, catalog) : [];
  const boardAction = pendingTarget ? (pendingTarget.kind === 'return' ? 'Return' : 'Destroy') : currentCard?.consume ? 'Consume' : 'Place';
  let statusMessage: string | null = null;
  if (match.result && !boardMotion) {
    const resultText = match.result.winner === 'player' ? 'Victory' : match.result.winner === 'opponent' ? 'Defeat' : 'Draw';
    const reason = match.result.reason === 'timeout' ? ' · Round limit reached'
      : match.result.reason === 'stalemate' ? ' · Both sides passed' : '';
    statusMessage = `${resultText}${reason}`;
  } else if (pendingTarget) {
    const remainingTargets = pendingTarget.kind === 'destroy' ? Math.min(pendingTarget.remaining, legalPositions.length) : 1;
    statusMessage = `Select ${remainingTargets} ${remainingTargets === 1 ? 'rune' : 'runes'} to ${boardAction.toLowerCase()}.`;
  } else if (currentCard && legalPositions.length === 0) {
    statusMessage = 'No eligible target';
  } else if (boardControl && !match.result) {
    statusMessage = passing ? 'No legal play · Passing' : match.activeSeat === 'player' ? 'Your turn' : 'Opponent’s turn';
  }
  const monster = Object.values(MONSTER_CATALOG).find(({ name }) => name === opponent.name);
  const {
    attack, placed, origin, landingDelay = 0, placementMist, placementLightning, handMist,
    projectile, fireFlares, runePulses, returns, lightningArcs, targetProjectiles,
  } = boardMotion ?? {};
  const placedRune = placed ? match.cards[placed.cardId] : undefined;
  const returnDelays = new Map(returns?.filter(({ destination }) => destination === 'hand').map(({ cardId, delay }) => [cardId, delay]));
  const pulsesFor = (cardId: string) => runePulses?.filter((pulse) => pulse.cardId === cardId);
  const getSocket = useCallback(({ row, column }: BoardPosition) =>
    boardSquare(boardRef.current, { row, column })?.querySelector('.combat-board__socket'), []);

  useImperativeHandle(handCardBoundsRef, () => (seat, index, part) => {
    const hand = seat === 'player' ? handRef.current : opponentHandRef.current;
    const selector = seat === 'player' && part !== 'card' ? '.shared-rune-card__artwork' : '.shared-rune-card';
    const bounds = hand?.children[index]?.querySelector(selector)?.getBoundingClientRect();
    return bounds?.width && bounds.height ? bounds : undefined;
  }, []);

  useLayoutEffect(() => {
    const artwork = flyingArtwork.current;
    if (!placed || !origin || !artwork) return;
    const socket = getSocket(placed.position);
    if (!socket) return;
    if (projectile) {
      const animation = animateProjectile(artwork, origin, socket.getBoundingClientRect(), projectile);
      return () => animation?.cancel();
    }
    const destination = (socket.querySelector('.combat-rune-artwork') ?? socket).getBoundingClientRect();
    const landing = artworkFrame(destination);
    const duration = RUNE_TRAVEL_MS + RUNE_FADE_MS;
    const animation = artwork.animate?.([
      { ...artworkFrame(origin), opacity: 1, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
      { ...landing, opacity: 1, offset: RUNE_TRAVEL_MS / duration },
      { ...landing, opacity: 0 },
    ], { duration, fill: 'both' });
    return () => animation?.cancel();
  }, [placed, origin, projectile, getSocket]);

  function counterMotion(seat: MatchSeat) {
    if (attack?.defender === seat) return { health: attack.health };
  }

  useEffect(() => {
    if (boardMotion || locked || draggingCard) return;
    if (selectedCardId || pendingTarget) {
      boardRef.current?.querySelector('button')?.focus();
    } else if (restoreDrawFocus.current) {
      restoreDrawFocus.current = false;
      if (canDraw) drawRef.current?.focus();
      else turnControlRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    } else if (restoreTurnFocus.current && canEndTurn) {
      restoreTurnFocus.current = false;
      const control = match.lineControl
        ? handRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')
        : turnControlRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
      control?.focus();
    }
  }, [boardMotion, canDraw, canEndTurn, locked, match, selectedCardId, pendingTarget, draggingCard]);

  useEffect(() => {
    if (boardRef.current?.querySelector('button')) return;
    const firstCard = handRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    const drawButton = drawRef.current;
    const endTurn = turnControlRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    (firstCard ?? (drawButton && !drawButton.disabled ? drawButton : endTurn))?.focus({ preventScroll: true });
  }, []);

  function drawCard() {
    restoreDrawFocus.current = true;
    setSelection(null);
    dispatch({ type: 'draw-card', seat: 'player' });
  }

  function trackCardPointer(cardId: string, event: ReactPointerEvent<HTMLButtonElement>) {
    if (!canPlay || event.pointerType !== 'mouse' || event.button !== 0) return;
    cardDrag.current = {
      cardId, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, started: false,
    };
  }

  function cancelCardDrag() {
    const drag = cardDrag.current;
    cardDrag.current = null;
    if (drag?.started) setSelection((current) => current?.source === 'drag' ? null : current);
  }

  function chooseSquare(position: BoardPosition, cardId = selectedCardId) {
    if (locked) return;
    restoreTurnFocus.current = true;
    if (pendingTarget) dispatch({ type: 'select-target', seat: 'player', position });
    else if (cardId) dispatch({ type: 'place-card', seat: 'player', cardId, position });
    setSelection(null);
  }

  function moveCardPointer(event: ReactPointerEvent<HTMLElement>) {
    const drag = cardDrag.current;
    if (drag?.pointerId !== event.pointerId) return;
    if (!(event.buttons & 1) || !canPlay) {
      cancelCardDrag();
      return;
    }
    if (drag.started || Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < CARD_DRAG_THRESHOLD) return;
    drag.started = true;
    suppressDragClick.current = true;
    playClick();
    setSelection({ cardId: drag.cardId, source: 'drag' });
  }

  function releaseCardPointer(event: ReactPointerEvent<HTMLElement>) {
    const drag = cardDrag.current;
    if (drag?.pointerId !== event.pointerId) return;
    cancelCardDrag();
    if (!drag.started || !canPlay) return;

    const cell = event.target instanceof Element ? event.target.closest<HTMLTableCellElement>('td[data-row][data-column]') : null;
    if (!cell || cell.closest('table') !== boardRef.current) return;

    const position = { row: Number(cell.dataset.row), column: Number(cell.dataset.column) };
    const legal = getLegalPlacementPositions(match, 'player', drag.cardId, catalog);
    if (legal.some(({ row, column }) => row === position.row && column === position.column)) {
      chooseSquare(position, drag.cardId);
    }
  }

  useEffect(() => {
    // A release outside the combat view can only cancel the drag.
    const cancel = (event: PointerEvent) => {
      if (cardDrag.current?.pointerId === event.pointerId) cancelCardDrag();
    };
    window.addEventListener('pointerup', cancel);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancelCardDrag);
    return () => {
      window.removeEventListener('pointerup', cancel);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', cancelCardDrag);
    };
  }, []);

  function keepTargetFocus(event: KeyboardEvent<HTMLTableElement>) {
    if (event.key !== 'Tab' || !pendingTarget || request?.status === 'failed') return;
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
      else if (events.some((event) => event.type === 'shield-blocked')) playShieldSound();

      for (const event of events) {
        if (event.type === 'card-played') {
          playRuneSound(cardMedia[match.cards[event.cardId].definitionId].spellSound);
        }
      }
    }
  }, [match.cards, match.combatLog, playAttackSound, playRuneSound, playShieldSound]);

  return (
    <main className="combat-screen combat-screen--match" style={{
      '--board-columns': match.rules.columns, '--board-rows': match.rules.rows,
      '--rune-return-duration': `${RUNE_RETURN_MS}ms`,
    } as CSSProperties}
      onPointerDownCapture={() => { suppressDragClick.current = false; }}
      onPointerMove={moveCardPointer}
      onPointerUp={releaseCardPointer}
      onClickCapture={(event) => {
        if (!suppressDragClick.current || event.detail === 0) return;
        suppressDragClick.current = false;
        event.stopPropagation();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        cancelCardDrag();
        setHoveredPosition(null);
        setFocusedPosition(null);
      }}>
      <header className="combat-toolbar">
        {actions}
        <CombatLogControl match={match} catalog={catalog} disabled={pendingTarget !== null} />
        <CombatRequestNotice request={request} />
      </header>
      <div className="combat-field" data-line-control={!!boardControl || undefined}>
        <div className="combat-sidebar combat-player">
          <CombatantPanel label="Player" points={boardControl?.points.player} counterMotion={counterMotion('player')} stats={boardControl ? undefined : {
            health: player.health, power: getBoardPower(match, 'player'), focus: player.focus, shield: getBoardShield(match, 'player'),
          }} />
          {!match.result && !boardControl && (
            <div className="combat-actions">
              <button ref={drawRef} type="button" disabled={!canDraw} onClick={drawCard}
                className="combat-button combat-button--draw">
                DRAW <CombatStatBadge stat="focus" />
              </button>
              <div ref={turnControlRef}>
                <EndTurnControl
                  buttonClassName="combat-button combat-button--primary"
                  disabled={!canEndTurn}
                  onClick={() => {
                    restoreTurnFocus.current = true;
                    setSelection(null);
                    dispatch({ type: 'end-turn', seat: 'player' });
                  }}
                />
              </div>
            </div>
          )}
          {statusMessage && (
            <div className="combat-messages">
              <RuneTargetMessage className="px-2 py-1">{statusMessage}</RuneTargetMessage>
            </div>
          )}
        </div>
        <table ref={boardRef} aria-label="Shared board" onKeyDown={keepTargetFocus} className="combat-board combat-metal-frame">
          {boardControl && <thead><tr>
            <td />
            {boardControl.columns.map((totals, column) => <th key={column} scope="col">
              <LineTotal label={`Column ${column + 1}`} totals={totals} seat="player" />
            </th>)}
            <td />
          </tr></thead>}
          <tbody>
            {match.board.map((cells, row) => (
              <tr key={row}>
                {boardControl && <th scope="row" className="combat-board__row-total">
                  <LineTotal label={`Row ${row + 1}`} totals={boardControl.rows[row]} seat="player" />
                </th>}
                {cells.map((cell, column) => {
                  const legal = !boardMotion && legalPositions.some((position) => position.row === row && position.column === column);
                  const instance = cell ? match.cards[cell.cardId] : null;
                  const card = instance ? cardDefinitions[instance.definitionId] : null;
                  const returnedHere = returns?.filter(({ position }) => position.row === row && position.column === column);
                  const removed = boardMotion?.removed.filter(({ position, cardId }) => position.row === row && position.column === column
                    && !returnedHere?.some((rune) => rune.cardId === cardId));
                  const flares = fireFlares?.filter(({ position }) => position.row === row && position.column === column);
                  const placedHere = placed?.position.row === row && placed.position.column === column;
                  const label = card && cell && instance
                    ? `${instance.owner === 'player' ? 'Player' : 'Opponent'} rune, ${card.name}, ${cell.power} Power${boardControl ? '' : `, ${cell.shield} Shield`}`
                    : 'Empty square';
                  const position = { row, column };
                  return (
                    <td key={column} aria-label={label} className="p-0" data-row={row} data-column={column}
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
                      <div className={`combat-board__socket combat-slate-socket${card && (pendingTarget || currentCard?.consume) && !legal && !boardMotion ? " combat-board__socket--ineligible" : ""}`}>
                        {removed?.map((rune) => {
                          const fadeOut = `rune-fade-out ${RUNE_FADE_MS}ms ease ${rune.delay}ms`;
                          const animation = rune.cardId === placed?.cardId
                            ? `rune-fade-in ${RUNE_FADE_MS}ms ease ${landingDelay}ms both, ${fadeOut} forwards`
                            : `${fadeOut} both`;
                          return <BoardRune showShield={!boardControl} key={rune.id} cell={rune} card={cardDefinitions[match.cards[rune.cardId].definitionId]}
                            owner={rune.owner} animation={animation} pulses={pulsesFor(rune.cardId)} decorative />;
                        })}
                        {returnedHere?.map((rune) => (
                          <div key={rune.id} className="combat-board__return" data-rune-return="out" style={{ animationDelay: `${rune.delay}ms` }}>
                            <BoardRune showShield={!boardControl} cell={rune} card={cardDefinitions[match.cards[rune.cardId].definitionId]} owner={rune.owner}
                              animation={placed?.cardId === rune.cardId ? `rune-fade-in ${RUNE_FADE_MS}ms ease ${landingDelay}ms both` : undefined}
                              pulses={pulsesFor(rune.cardId)} decorative />
                          </div>
                        ))}
                        {card && cell && instance && (
                          <BoardRune showShield={!boardControl} key={cell.cardId} card={card} cell={cell} owner={instance.owner} pulses={pulsesFor(cell.cardId)}
                            animation={placed?.cardId === cell.cardId ? `rune-fade-in ${RUNE_FADE_MS}ms ease ${landingDelay}ms both` : undefined} />
                        )}
                        {placementMist && placedHere && <RuneMist key={placed.id} discipline={placementMist} delay={landingDelay} />}
                        {removed?.map((rune) => rune.smoke && <RuneMist key={rune.id} discipline="void" delay={rune.delay} />)}
                        {flares?.map((flare) => <FireFlare key={flare.id} delay={flare.delay} />)}
                        {legal && (
                          <button
                            type="button"
                            className="combat-board__target"
                            aria-disabled={locked || undefined}
                            aria-label={`${boardAction} at row ${row + 1}, column ${column + 1}`}
                            onKeyDown={(event) => moveBoardFocus(event, row, column)}
                            onClick={() => chooseSquare(position)}
                          >
                          </button>
                        )}
                      </div>
                    </td>
                  );
                })}
                {boardControl && <td className="combat-board__row-total">
                  <LineTotal label={`Row ${row + 1}`} totals={boardControl.rows[row]} seat="opponent" />
                </td>}
              </tr>
            ))}
          </tbody>
          {boardControl && <tfoot><tr>
            <td />
            {boardControl.columns.map((totals, column) => <td key={column}>
              <LineTotal label={`Column ${column + 1}`} totals={totals} seat="opponent" />
            </td>)}
            <td />
          </tr></tfoot>}
        </table>
        <div className="combat-sidebar combat-opponent">
          <CombatantPanel label="Opponent" monster={monster} points={boardControl?.points.opponent} counterMotion={counterMotion('opponent')} stats={boardControl ? undefined : {
            health: opponent.health, power: getBoardPower(match, 'opponent'), focus: opponent.focus, shield: getBoardShield(match, 'opponent'),
          }}>
            <p aria-live="polite" className="sr-only">{opponent.hand.length} {opponent.hand.length === 1 ? 'rune' : 'runes'} in hand</p>
            {previewCard && (
              <div className="combat-board-preview" id={previewId} role="tooltip">
                <SharedRuneCard powerOnly={!!boardControl} card={previewCard} owner={previewInstance?.owner} size="hand" />
              </div>
            )}
          </CombatantPanel>
          <CombatHand listRef={opponentHandRef} faceDown label="Opponent hand" cards={opponent.hand.map((id) => ({ id }))} returnDelays={returnDelays} />
        </div>
      </div>
      <footer>
        <CombatHand powerOnly={!!boardControl} listRef={handRef} disabled={!canPlay} selectedId={selectedCardId} returnDelays={returnDelays}
          cards={player.hand.map((id) => ({ id, card: cardDefinitions[match.cards[id].definitionId] }))}
          onSelect={(cardId) => {
            playClick();
            setSelection((current) => current?.cardId === cardId ? null : { cardId, source: 'click' });
          }}
          onCardPointerDown={trackCardPointer} />
      </footer>
      {placedRune && origin && !placementLightning && (
        <div ref={flyingArtwork} className="combat-board__flying-artwork" data-projectile={projectile} aria-hidden="true">
          {projectile ? <RuneProjectile discipline={projectile} /> : <CombatRuneArtwork cardId={placedRune.definitionId} owner={placedRune.owner} />}
        </div>
      )}
      {handMist?.map(({ cardId, bounds, discipline }) => <RuneMist key={cardId} bounds={bounds} discipline={discipline} />)}
      {targetProjectiles?.map((motion) => <TargetProjectile key={motion.id} motion={motion} getSocket={getSocket} />)}
      {lightningArcs?.map((arc) => <LightningArc key={arc.id} arc={arc} getSocket={getSocket} />)}
    </main>
  );
}
