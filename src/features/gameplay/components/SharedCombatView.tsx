import { useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type Ref } from 'react';
import type { BoardPosition, CombatCardDefinition, CombatCatalog, MatchCommand, MatchSeat, PlacedCard, SharedMatch } from '../../../types/sharedCombat';
import { MONSTER_CATALOG } from '../../../utils/monsterCatalog';
import { SHARED_COMBAT_CATALOG, STARTER_CARD_MEDIA } from '../../../utils/sharedCombatCatalog';
import { canDrawMatchCard, DRAW_FOCUS_COST, getBoardPower, getBoardShield, getLegalPlacementPositions, getPendingTargetPositions, PLAY_FOCUS_COST } from '../../../utils/sharedCombatQueries';
import { useClickSound } from '../../../hooks/useClickSound';
import { useEnemyAttackSound } from '../../../hooks/useEnemyAttackSound';
import { useShieldSound } from '../../../hooks/useShieldSound';
import { useRuneSound } from '../../../hooks/useRuneSound';
import fireTriggerSound from '../../../assets/sounds/trigger_fire.mp3';
import type { CombatRequestState } from '../hooks/useGameSession';
import { CombatantPanel } from './CombatantPanel';
import { CombatCardFlight } from './CombatCardFlight';
import { CombatHand } from './CombatHand';
import { CombatLogControl } from './CombatLog';
import { CombatPiles } from './CombatPiles';
import type { CombatPile } from './CombatPiles';
import { CombatRequestNotice } from './CombatRequestNotice';
import { CombatStatBadge } from './CombatStatBadge';
import { CombatRuneArtwork } from './CombatRuneArtwork';
import { EndTurnControl } from './EndTurnControl';
import { FireFlare } from './FireFlare';
import { getHandCardRotation } from './Player/handCardLayout';
import { RuneArc } from './RuneArc';
import { RuneMist } from './RuneMist';
import { RuneTargetMessage } from './RuneTargetMessage';
import { RuneProjectile } from './RuneProjectile';
import { SharedRuneCard } from './SharedRuneCard';
import { PILE_TRANSFER_MS, RUNE_FADE_MS, RUNE_RETURN_MS, RUNE_TRAVEL_MS, type CombatBoardMotion, type GetHandCardBounds, type HandCardBounds, type ProjectileDiscipline, type RunePulse } from './combatBoardMotion';
import type { CombatPlayback } from './combatTurnPlayback';
import './CombatScene.css';
import './SharedCombatView.css';

const cardDefinitions: CombatCatalog['cards'] = SHARED_COMBAT_CATALOG.cards;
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

function BoardRune({ card, cell, owner, animation, pulses, decorative = false }: {
  card: CombatCardDefinition;
  cell: PlacedCard;
  owner: MatchSeat;
  animation?: string;
  pulses?: readonly RunePulse[];
  decorative?: boolean;
}) {
  return (
    <div aria-hidden={decorative || undefined} style={{ animation }}
      className="combat-board__rune" data-owner={owner}>
      <CombatRuneArtwork cardId={card.id} owner={owner} label={decorative ? undefined : card.name} glow pulses={pulses} />
      <div aria-hidden="true" className="combat-board__rune-stats">
        <CombatStatBadge stat="power" value={cell.power} />
        <CombatStatBadge stat="shield" value={cell.shield} />
      </div>
    </div>
  );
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
  ], { duration, delay });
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
    <RuneProjectile discipline={motion.discipline} delay={motion.delay} />
  </div>;
}

function usePlaybackFrame(playback: CombatPlayback | null | undefined) {
  const [progress, setProgress] = useState<{ playback: CombatPlayback; frame: CombatPlayback['frames'][number] | null }>();
  useLayoutEffect(() => {
    if (!playback) return;
    const timers = playback.frames.slice(1).map((frame) => window.setTimeout(() => setProgress({ playback, frame }), frame.delay));
    timers.push(window.setTimeout(() => setProgress({ playback, frame: null }), playback.handoffDelay));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [playback]);
  return playback && (progress?.playback === playback ? progress.frame : playback.frames[0]);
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
  const combatRef = useRef<HTMLElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const boardRef = useRef<HTMLTableElement>(null);
  const handRef = useRef<HTMLUListElement>(null);
  const opponentHandRef = useRef<HTMLUListElement>(null);
  const flyingArtwork = useRef<HTMLDivElement>(null);
  const drawRef = useRef<HTMLButtonElement>(null);
  const previewId = useId();
  const turnControlRef = useRef<HTMLDivElement>(null);
  const needsInitialFocus = useRef(true);
  const restoreTurnFocus = useRef(match.activeSeat === 'opponent');
  const restoreDrawFocus = useRef(false);
  const playedLogEntries = useRef(match.combatLog.length);
  const playClick = useClickSound();
  const playAttackSound = useEnemyAttackSound();
  const playShieldSound = useShieldSound();
  const playRuneSound = useRuneSound();
  const sounds = useRef({ playAttackSound, playShieldSound, playRuneSound });
  useLayoutEffect(() => {
    sounds.current = { playAttackSound, playShieldSound, playRuneSound };
  }, [playAttackSound, playRuneSound, playShieldSound]);
  const turnPlayback = boardMotion?.turnPlayback;
  const frame = usePlaybackFrame(turnPlayback ?? boardMotion?.castPlayback);
  const turnFrame = turnPlayback ? frame : null;
  const visibleMatch = frame ? { ...match, board: frame.board, sides: frame.sides } : match;
  const { player, opponent } = visibleMatch.sides;
  const playerHand = turnFrame && turnPlayback ? turnPlayback.hands.player : player.hand;
  const opponentHand = turnFrame && turnPlayback ? turnPlayback.hands.opponent : opponent.hand;
  const activeSeat = turnFrame || match.result ? null : match.activeSeat;
  const pendingTarget = match.pendingTarget?.seat === 'player' ? match.pendingTarget : null;
  const targeting = pendingTarget !== null && !boardMotion;
  const locked = !!request && request.status !== 'idle';
  const canEndTurn = !locked && !boardMotion && match.activeSeat === 'player' && !match.result && !pendingTarget;
  const canDraw = !locked && !boardMotion && canDrawMatchCard(match, 'player');
  const canPlay = canEndTurn && player.focus >= PLAY_FOCUS_COST;
  const currentCard = selectedCardId ? cardDefinitions[match.cards[selectedCardId].definitionId] : null;
  const canFocusRune = !selectedCardId && !pendingTarget;
  const previewPosition = hoveredPosition ?? (canFocusRune || targeting ? focusedPosition : null);
  const previewCell = previewPosition && visibleMatch.board[previewPosition.row]?.[previewPosition.column];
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
  const {
    attack, placed, origin, landingDelay = 0, placementMist, placementArc, handMist,
    projectile, fireFlares, runePulses, returns, lightningArcs, lifeArcs, targetProjectiles, pileTransfers,
  } = boardMotion ?? {};
  const placedRune = placed ? match.cards[placed.cardId] : undefined;
  const arrivals = new Map<string, { delay: number; duration: number }>();
  returns?.forEach(({ cardId, delay, destination }) => {
    if (destination === 'hand') arrivals.set(cardId, { delay, duration: RUNE_RETURN_MS });
  });
  pileTransfers?.forEach(({ cardId, delay, to }) => {
    if (to === 'hand' && cardId) arrivals.set(cardId, { delay, duration: PILE_TRANSFER_MS });
  });
  const pulsesFor = (cardId: string) => runePulses?.filter((pulse) => pulse.cardId === cardId);
  const getSocket = useCallback(({ row, column }: BoardPosition) =>
    boardRef.current?.rows[row]?.cells[column]?.querySelector('.combat-board__socket'), []);
  const getHealthCounter = useCallback((seat: MatchSeat) =>
    combatRef.current?.querySelector(`[data-side="${seat}"] [data-stat="health"]`), []);
  const getHandCard = useCallback((seat: MatchSeat, index: number) =>
    (seat === 'player' ? handRef.current : opponentHandRef.current)?.children[index]?.querySelector<HTMLElement>('.shared-rune-card'), []);
  const getPileFrame = (seat: MatchSeat, pile: CombatPile) => {
    const card = footerRef.current?.querySelector<HTMLElement>(`[data-seat="${seat}"] [data-pile="${pile}"]`);
    if (card) return { bounds: card.getBoundingClientRect(), height: card.offsetHeight };
  };
  function getHandFrame(seat: MatchSeat, cardId: string) {
    const hand = seat === 'player' ? playerHand : opponentHand;
    const index = hand.indexOf(cardId);
    const card = index < 0 ? undefined : getHandCard(seat, index);
    if (card) return { bounds: card.getBoundingClientRect(), height: card.offsetHeight, rotation: getHandCardRotation(hand.length, index) };
  }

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
    if (attack?.defender === seat && (!turnPlayback || turnFrame?.attacking)) return { health: attack.health };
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
      turnControlRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    }
  }, [boardMotion, canDraw, canEndTurn, locked, match, selectedCardId, pendingTarget, draggingCard]);

  useEffect(() => {
    if (boardMotion || !needsInitialFocus.current) return;
    needsInitialFocus.current = false;
    if (boardRef.current?.querySelector('button')) return;
    const firstCard = handRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    const drawButton = drawRef.current;
    const endTurn = turnControlRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    (firstCard ?? (drawButton && !drawButton.disabled ? drawButton : endTurn))?.focus({ preventScroll: true });
  }, [boardMotion]);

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

    const cell = event.target instanceof Element ? event.target.closest('td') : null;
    const row = cell?.closest('tr');
    if (!cell || !row || row.closest('table') !== boardRef.current) return;

    const position = { row: row.rowIndex, column: cell.cellIndex };
    const legal = getLegalPlacementPositions(match, 'player', drag.cardId, SHARED_COMBAT_CATALOG);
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
    const timers: number[] = [];
    const scheduleCue = (delay: number, play: () => void) => {
      if (delay === 0) play();
      else timers.push(window.setTimeout(play, delay));
    };
    const playDamageCue = (damage: boolean) => {
      const sound = damage ? sounds.current.playAttackSound : sounds.current.playShieldSound;
      sound();
    };
    for (const { events } of newEntries) {
      const attack = events.find((event) => event.type === 'attack-committed');
      const damageCues = new Map<number, boolean>();
      for (const event of events) {
        if (event.type === 'card-played') sounds.current.playRuneSound(cardMedia[match.cards[event.cardId].definitionId].spellSound);
        if (event.type === 'effect-triggered') {
          const definition = cardDefinitions[match.cards[event.cardId]?.definitionId];
          if (definition?.disciplineId === 'fire' && definition.passive?.trigger === event.trigger) {
            const delay = boardMotion?.eventDelays.get(event.id) ?? 0;
            scheduleCue(delay, () => sounds.current.playRuneSound(fireTriggerSound));
          }
        }
        if (attack && event.parentEventId === attack.id && (event.type === 'health-damaged' || event.type === 'shield-blocked')) {
          const delay = turnPlayback ? boardMotion?.eventDelays.get(event.id) ?? 0 : 0;
          damageCues.set(delay, event.type === 'health-damaged' || damageCues.get(delay) === true);
        }
      }
      for (const [delay, damage] of damageCues) {
        scheduleCue(delay, () => playDamageCue(damage));
      }
    }
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [boardMotion, match.cards, match.combatLog, turnPlayback]);

  return (
    <main ref={combatRef} className="combat-screen combat-screen--match" data-targeting={targeting || undefined} style={{
      '--board-columns': match.rules.columns, '--board-rows': match.rules.rows,
      '--rune-fade-duration': `${RUNE_FADE_MS}ms`,
    } as CSSProperties}
      onPointerDownCapture={() => { suppressDragClick.current = false; }}
      onPointerMove={moveCardPointer}
      onPointerUp={releaseCardPointer}
      onMouseDownCapture={(event) => {
        if (targeting && event.target instanceof Element && !event.target.closest('.combat-board__target, .combat-messages button')) {
          event.preventDefault();
        }
      }}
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
        {actions && <div className="combat-toolbar__actions" inert={pendingTarget !== null}>{actions}</div>}
        <CombatLogControl match={match} catalog={SHARED_COMBAT_CATALOG} disabled={pendingTarget !== null} />
      </header>
      <div className="combat-field">
        <div className="combat-sidebar combat-player">
          <CombatantPanel label="Player" name={player.name} active={activeSeat === 'player'} immediateCounters={!!turnPlayback} counterMotion={counterMotion('player')} stats={{
            health: player.health, power: getBoardPower(visibleMatch, 'player'), focus: player.focus, shield: getBoardShield(visibleMatch, 'player'),
          }} />
          {!match.result && (
            <div className="combat-actions">
              <button ref={drawRef} type="button" disabled={!canDraw} onClick={drawCard}
                className="combat-button combat-button--draw">
                DRAW <CombatStatBadge stat="focus" value={DRAW_FOCUS_COST} />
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
          {(statusMessage || locked) && (
            <div className="combat-messages">
              {statusMessage && <RuneTargetMessage className="px-2 py-1">{statusMessage}</RuneTargetMessage>}
              <CombatRequestNotice request={request} />
            </div>
          )}
        </div>
        <table ref={boardRef} aria-label="Shared board" onKeyDown={keepTargetFocus} className="combat-board combat-metal-frame">
          <tbody>
            {visibleMatch.board.map((cells, row) => (
              <tr key={row}>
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
                    ? `${instance.owner === 'player' ? 'Player' : 'Opponent'} rune, ${card.name}, ${cell.power} Power, ${cell.shield} Shield`
                    : 'Empty square';
                  const position = { row, column };
                  const previewDescription = previewCard && previewPosition?.row === row && previewPosition.column === column ? previewId : undefined;
                  return (
                    <td key={column} aria-label={label} className="p-0"
                      aria-describedby={previewDescription}
                      tabIndex={card && canFocusRune ? 0 : undefined}
                      onMouseEnter={() => setHoveredPosition(card ? position : null)}
                      onMouseLeave={() => setHoveredPosition(null)}
                      onFocus={(event) => {
                        if ((event.target === event.currentTarget || targeting) && event.target.matches(':focus-visible')) {
                          setFocusedPosition(position);
                        }
                      }}
                      onBlur={() => setFocusedPosition(null)}>
                      <div className="combat-board__socket combat-slate-socket" data-spotlight={(targeting && legal) || undefined}>
                        {removed?.map((rune) => {
                          const fadeOut = `rune-fade-out ${RUNE_FADE_MS}ms ease ${rune.delay}ms`;
                          const animation = rune.cardId === placed?.cardId
                            ? `rune-fade-in ${RUNE_FADE_MS}ms ease ${landingDelay}ms both, ${fadeOut} forwards`
                            : `${fadeOut} both`;
                          return <BoardRune key={rune.id} cell={cell?.cardId === rune.cardId ? cell : rune} card={cardDefinitions[match.cards[rune.cardId].definitionId]}
                            owner={rune.owner} animation={animation} pulses={pulsesFor(rune.cardId)} decorative />;
                        })}
                        {returnedHere?.map((rune) => (
                          <div key={rune.id} className="combat-board__return" data-rune-return="out"
                            style={{ animationDelay: `${rune.delay}ms` }}>
                            <BoardRune cell={cell?.cardId === rune.cardId ? cell : rune} card={cardDefinitions[match.cards[rune.cardId].definitionId]} owner={rune.owner}
                              animation={placed?.cardId === rune.cardId ? `rune-fade-in ${RUNE_FADE_MS}ms ease ${landingDelay}ms both` : undefined}
                              pulses={pulsesFor(rune.cardId)} decorative />
                          </div>
                        ))}
                        {card && cell && instance && !removed?.some(({ cardId }) => cardId === cell.cardId)
                          && !returnedHere?.some(({ cardId }) => cardId === cell.cardId) && (
                          <BoardRune key={cell.cardId} card={card} cell={cell} owner={instance.owner} pulses={pulsesFor(cell.cardId)}
                            animation={placed?.cardId === cell.cardId ? `rune-fade-in ${RUNE_FADE_MS}ms ease ${landingDelay}ms both` : undefined} />
                        )}
                        {placementMist && placedHere && <RuneMist key={placed.id} discipline={placementMist} delay={landingDelay} />}
                        {removed?.map((rune) => rune.smoke && <RuneMist key={rune.id} discipline="void" delay={rune.delay} />)}
                        {flares?.map(({ id, delay, duration }) => <FireFlare key={id} delay={delay} duration={duration} />)}
                        {legal && (
                          <button
                            type="button"
                            className="combat-board__target"
                            aria-disabled={locked || undefined}
                            aria-describedby={previewDescription}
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
              </tr>
            ))}
          </tbody>
        </table>
        <div className="combat-sidebar combat-opponent">
          <CombatantPanel label="Opponent" name={opponent.name} monster={monster} active={activeSeat === 'opponent'} immediateCounters={!!turnPlayback} counterMotion={counterMotion('opponent')} stats={{
            health: opponent.health, power: getBoardPower(visibleMatch, 'opponent'), focus: opponent.focus, shield: getBoardShield(visibleMatch, 'opponent'),
          }}>
            <p aria-live="polite" className="sr-only">{opponent.hand.length} {opponent.hand.length === 1 ? 'rune' : 'runes'} in hand</p>
            {previewCard && (
              <div className="combat-board-preview" id={previewId} role="tooltip">
                <SharedRuneCard card={previewCard} size="hand" />
              </div>
            )}
          </CombatantPanel>
          <CombatHand listRef={opponentHandRef} faceDown label="Opponent hand" cards={opponentHand.map((id) => ({ id }))} arrivals={arrivals} />
        </div>
      </div>
      <footer ref={footerRef} className="combat-footer">
        <CombatPiles match={match} seat="player" disabled={pendingTarget !== null} />
        <CombatHand listRef={handRef} disabled={!canPlay} selectedId={selectedCardId} arrivals={arrivals}
          cards={playerHand.map((id) => ({ id, card: cardDefinitions[match.cards[id].definitionId] }))}
          onSelect={(cardId) => {
            playClick();
            setSelection((current) => current?.cardId === cardId ? null : { cardId, source: 'click' });
          }}
          onCardPointerDown={trackCardPointer} />
        <CombatPiles match={match} seat="opponent" />
      </footer>
      {placedRune && origin && !placementArc && (
        <div ref={flyingArtwork} className="combat-board__flying-artwork" data-projectile={projectile} aria-hidden="true">
          {projectile ? <RuneProjectile discipline={projectile} /> : <CombatRuneArtwork cardId={placedRune.definitionId} owner={placedRune.owner} />}
        </div>
      )}
      {handMist?.map(({ cardId, bounds, discipline, delay }) => <RuneMist key={cardId} bounds={bounds} discipline={discipline} delay={delay} />)}
      {targetProjectiles?.map((motion) => <TargetProjectile key={motion.id} motion={motion} getSocket={getSocket} />)}
      {lightningArcs?.map((arc) => <RuneArc key={arc.id} discipline="lightning" arc={arc} getSocket={getSocket} getHealthCounter={getHealthCounter} />)}
      {lifeArcs?.map((arc) => <RuneArc key={arc.id} discipline="life" arc={arc} getSocket={getSocket} getHealthCounter={getHealthCounter} />)}
      {returns?.map(({ id, cardId, owner, position, destination, delay }) => (
        <CombatCardFlight key={id} card={cardDefinitions[match.cards[cardId].definitionId]} seat={owner} delay={delay} duration={RUNE_RETURN_MS}
          getRoute={() => {
            const bounds = getSocket(position)?.getBoundingClientRect();
            return { from: bounds && { bounds }, to: destination === 'hand' ? getHandFrame(owner, cardId) : getPileFrame(owner, 'discard') };
          }} />
      ))}
      {pileTransfers?.map(({ id, cardId, seat, from, to, delay }) => (
        <CombatCardFlight key={id} seat={seat} delay={delay} duration={PILE_TRANSFER_MS}
          card={from.zone === 'hand' && seat === 'player' && cardId ? cardDefinitions[match.cards[cardId].definitionId] : undefined}
          keepOriginVisible={from.zone === 'hand' && !turnPlayback}
          getRoute={() => ({
            from: from.zone === 'draw' ? getPileFrame(seat, 'draw') : from,
            to: to === 'hand' && cardId ? getHandFrame(seat, cardId) : getPileFrame(seat, 'discard'),
          })} />
      ))}
    </main>
  );
}
