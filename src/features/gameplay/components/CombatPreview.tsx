import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from 'zustand';
import type { BoardPosition, CardTargetFilter, CastEffect, CombatCardDefinition, CombatCatalog } from '../../../types/sharedCombat';
import { CARD_DEFINITIONS } from '../../../utils/cardCatalog';
import { createCombatPreviewStore, PREVIEW_COMBAT_CATALOG } from '../../../state/stores/combatPreviewStore';
import { getBoardPower, getLegalPlacementPositions } from '../../../utils/sharedCombat';
import { getPendingDestroyPositions } from '../../../utils/sharedCombatEffects';
import { useEnemyAttackSound } from '../../../hooks/useEnemyAttackSound';
import { useShieldSound } from '../../../hooks/useShieldSound';
import { useRuneSound } from '../../../hooks/useRuneSound';
import { CombatLog } from './CombatLog';
import { EndTurnControl } from './EndTurnButton';
import { CardView } from './Player/CardView';
import { RuneTargetMessage } from './RuneTargetPrompt';

const cardDefinitions: CombatCatalog['cards'] = PREVIEW_COMBAT_CATALOG.cards;
const playerCardBorder = 'border-[#65baff]';
const opponentCardBorder = 'border-[#ffa45e]';
const boardStatBadge = 'flex min-w-6 items-center justify-center gap-0.5 rounded-sm bg-[#141313]/95 px-1 py-0.5 font-pixel text-xs leading-none';
const cardArt: Record<string, (typeof CARD_DEFINITIONS)[keyof typeof CARD_DEFINITIONS]> = {
  cinder: CARD_DEFINITIONS.Firebolt,
  furnace: CARD_DEFINITIONS.Firebolt,
  scorch: CARD_DEFINITIONS.Scorch,
  rimeguard: CARD_DEFINITIONS.FrostShield,
  gust: CARD_DEFINITIONS.Headwind,
  'void-shard': CARD_DEFINITIONS.ShadowBolt,
  sprout: CARD_DEFINITIONS.Heal,
  spark: CARD_DEFINITIONS.LightningBolt,
  thunderclap: CARD_DEFINITIONS.LightningBolt,
};

function describeTarget(filter: CardTargetFilter & { adjacent?: boolean }, noun = 'card') {
  const discipline = PREVIEW_COMBAT_CATALOG.disciplines.find(({ id }) => id === filter.disciplineId)?.name;
  const bounds = [
    filter.minPower && `Power ${filter.minPower.inclusive ? '≥' : '>'} ${filter.minPower.value}`,
    filter.maxPower && `Power ${filter.maxPower.inclusive ? '≤' : '<'} ${filter.maxPower.value}`,
  ].filter(Boolean).join(', ');
  return [filter.adjacent && 'adjacent', filter.owner, discipline, `${noun}${bounds ? ` (${bounds})` : ''}`].filter(Boolean).join(' ');
}

function describeEffect(effect: CastEffect): string {
  if (effect.type === 'gain-power') return `${effect.amount < 0 ? 'Lose' : 'Gain'} ${Math.abs(effect.amount)} Power.`;
  if (effect.type === 'grant-shield') {
    const target = effect.target === 'self' ? 'this card' : `the ${effect.adjacent ? 'adjacent ' : ''}friendly card with the least Shield`;
    return `Give ${effect.amount} Shield to ${target}.`;
  }
  const count = effect.selection === 'all' ? 'all' : `${effect.count}${effect.selection === 'random' ? ' random' : ''}`;
  const plural = effect.selection === 'all' || effect.count !== 1 ? 's' : '';
  const target = describeTarget(effect.filter ?? {}, `card${plural}`);
  return `Destroy ${count} ${target}.${effect.powerPerDestroyed ? ` +${effect.powerPerDestroyed} Power each.` : ''}`;
}

const passiveLabels = { 'start-turn': 'Start of turn', 'end-turn': 'End of turn', overload: 'Overload' };

function describePreviewCard({ power, shield, consume, cast, passive }: CombatCardDefinition): string {
  const stats = `${power} Power${shield ? ` · ${shield} Shield` : ''}`;
  const lines = [stats];
  if (consume) lines.push(`Consume a ${describeTarget(consume)}. Absorb its Power.`);
  if (cast) lines.push(describeEffect(cast));
  if (passive) lines.push(`${passiveLabels[passive.trigger]} · ${describeEffect(passive.effect)}`);
  return lines.join('\n');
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

export function CombatPreview() {
  const [store, setStore] = useState(createCombatPreviewStore);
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
  const pendingDestroy = match.pendingDestroy;
  const currentCard = selectedCardId ? cardDefinitions[match.cards[selectedCardId].definitionId] : null;
  const legalPositions = pendingDestroy
    ? getPendingDestroyPositions(match, PREVIEW_COMBAT_CATALOG)
    : selectedCardId ? getLegalPlacementPositions(match, 'player', selectedCardId, PREVIEW_COMBAT_CATALOG) : [];
  const boardAction = pendingDestroy ? 'Destroy' : currentCard?.consume ? 'Consume' : 'Place';
  const remainingTargets = pendingDestroy ? Math.min(pendingDestroy.remaining, legalPositions.length) : 0;
  const round = Math.ceil((match.completedTurns + (match.result ? 0 : 1)) / 2);
  const resultText = match.result?.winner === 'player' ? 'Victory' : match.result?.winner === 'opponent' ? 'Defeat' : 'Draw';

  useEffect(() => {
    if (selectedCardId || pendingDestroy) boardRef.current?.querySelector('button')?.focus();
  }, [selectedCardId, pendingDestroy]);

  function chooseSquare(position: BoardPosition) {
    if (pendingDestroy) dispatch({ type: 'select-target', seat: 'player', position });
    else if (selectedCardId) dispatch({ type: 'place-card', seat: 'player', cardId: selectedCardId, position });
    setSelectedCardId(null);
    if (!store.getState().match.pendingDestroy) turnControlRef.current?.querySelector('button')?.focus();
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
          <p>{player.health} HP · {getBoardPower(match, 'player')} Board Power</p>
        </section>
        <section aria-label="Opponent" className="pixel-panel px-4 py-3 text-right">
          <h2 className="font-pixel">{opponent.name}</h2>
          <p>{opponent.health} HP · {getBoardPower(match, 'opponent')} Board Power · {opponent.hand.length} cards in hand</p>
        </section>
      </div>
      {pendingDestroy ? (
        <RuneTargetMessage className="self-center px-4 py-2">Select {remainingTargets} {remainingTargets === 1 ? 'card' : 'cards'} to destroy.</RuneTargetMessage>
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
        <CombatLog match={match} catalog={PREVIEW_COMBAT_CATALOG} />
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
                description={describePreviewCard(card)}
                size="compact"
                className={playerCardBorder}
                disabled={match.result !== null || pendingDestroy !== null}
                isSelected={selectedCardId === cardId}
                onClick={() => setSelectedCardId((current) => current === cardId ? null : cardId)}
              />
            </li>
          );
        })}
      </ul>
      <div ref={turnControlRef} className="flex justify-center">
        {match.result ? (
          <button type="button" className="pixel-button pixel-button--utility" onClick={() => {
            playedLogEntries.current = 0;
            setStore(createCombatPreviewStore());
          }}>
            Play Again
          </button>
        ) : (
          <EndTurnControl
            disabled={match.activeSeat !== 'player' || pendingDestroy !== null}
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
