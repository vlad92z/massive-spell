import type { BoardPosition, CastEffect, CombatCatalog, CombatCardDefinition, MatchCommand, MatchSeat, SharedMatch } from '../types/sharedCombat';
import { applyMatchCommand } from './sharedCombat';
import { BASE_FOCUS, canDrawMatchCard, getLegalPlacementPositions, getPendingTargetPositions, PLAY_FOCUS_COST } from './sharedCombatQueries';
import { chooseSharedOpponentCommand } from './sharedCombatOpponent';

export const TURN_SEARCH_POLICY_VERSION = 'turn-search-v2';

const BEAM_WIDTH = 4;
const MAX_PLAYS = 3;
const MAX_PREVIEWS = 96;
const WIN_SCORE = Infinity;
const DRAW_VALUE = 1.25;

interface SearchNode {
  match: SharedMatch;
  firstCommand?: MatchCommand;
  plays: number;
  rank: number;
  overflow: boolean;
}

function hasAdjacentEffect(effect?: CastEffect): boolean {
  return (effect?.type === 'destroy' || effect?.type === 'return' || effect?.type === 'grant-power')
    && effect.filter?.adjacent === true;
}

interface BoardRune {
  position: BoardPosition;
  definition: CombatCardDefinition;
  owner: MatchSeat;
}

function representativePositions(
  positions: BoardPosition[], definition: CombatCardDefinition, seat: MatchSeat, occupied: BoardRune[], adjacentSources: BoardRune[],
): BoardPosition[] {
  if (positions.length < 2 || definition.consume) return positions;
  const nearbyRunes = hasAdjacentEffect(definition.cast) || hasAdjacentEffect(definition.passive?.effect) ? occupied : adjacentSources;
  const trigger = definition.passive?.trigger;
  const orderedRunes = trigger === 'start-turn' || trigger === 'end-turn' || trigger === 'overload'
    ? occupied.filter((rune) => rune.definition.passive?.trigger === trigger && (trigger === 'overload' || rune.owner === seat))
    : [];
  if (!nearbyRunes.length && !orderedRunes.length) return [positions[0]];

  // Keep one square for each set of adjacent runes and each relevant trigger order.
  const seen = new Set<string>();
  return positions.filter(({ row, column }) => {
    let order = 0;
    for (const { position } of orderedRunes) {
      if (position.row < row || (position.row === row && position.column < column)) order += 1;
    }
    let key = `${order}:`;
    for (const { position } of nearbyRunes) {
      key += Math.max(Math.abs(position.row - row), Math.abs(position.column - column)) === 1 ? '1' : '0';
    }
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function* placements(match: SharedMatch, seat: MatchSeat, catalog: CombatCatalog): Generator<MatchCommand> {
  const side = match.sides[seat];
  if (side.focus < PLAY_FOCUS_COST || !side.hand.length) return;

  const occupied: BoardRune[] = [];
  const adjacentSources: BoardRune[] = [];
  match.board.forEach((cells, row) => cells.forEach((cell, column) => {
    if (!cell) return;
    const { owner, definitionId } = match.cards[cell.cardId];
    const definition = catalog.cards[definitionId];
    const rune = { position: { row, column }, definition, owner };
    occupied.push(rune);
    if (hasAdjacentEffect(definition.passive?.effect)) adjacentSources.push(rune);
  }));

  let empty: BoardPosition[] | undefined;
  const seen = new Set<string>();
  for (const cardId of side.hand) {
    const { definitionId } = match.cards[cardId];
    if (seen.has(definitionId)) continue;
    seen.add(definitionId);
    const definition = catalog.cards[definitionId];
    const legal = definition.consume ? getLegalPlacementPositions(match, seat, cardId, catalog)
      : (empty ??= getLegalPlacementPositions(match, seat, cardId, catalog));
    for (const position of representativePositions(legal, definition, seat, occupied, adjacentSources)) {
      yield { type: 'place-card', seat, cardId, position };
    }
  }
}

function scoreTurn(match: SharedMatch, seat: MatchSeat, enemy: MatchSeat, catalog: CombatCatalog): number {
  if (match.result) return match.result.winner === null ? 0 : match.result.winner === seat ? WIN_SCORE : -WIN_SCORE;

  const side = match.sides[seat];
  const opponent = match.sides[enemy];
  let attack = 0;
  let incoming = 0;
  let passiveValue = 0;
  let shield = 0;
  let enemyShield = 0;
  for (const row of match.board) {
    for (const cell of row) {
      if (!cell) continue;
      const { owner, definitionId } = match.cards[cell.cardId];
      const friendly = owner === seat;
      if (friendly) {
        attack += cell.power;
        shield += cell.shield;
      } else {
        incoming += cell.power;
        enemyShield += cell.shield;
      }

      const passive = catalog.cards[definitionId].passive;
      if (passive?.trigger !== 'start-turn') continue;
      const { effect } = passive;
      if (effect.type === 'self-damage') passiveValue -= (friendly ? 0.8 : -0.8)
        * (effect.amount === 'source-power' ? cell.power : effect.amount === 'source-stats' ? cell.power + cell.shield : effect.amount);
    }
  }

  let handValue = 0;
  for (const cardId of side.hand) {
    const { power, shield } = catalog.cards[match.cards[cardId].definitionId];
    handValue += 0.85 + 0.12 * power + 0.06 * shield;
  }

  const netAttack = Math.max(0, attack - enemyShield);
  const netIncoming = Math.max(0, incoming - shield);
  return 1.25 * (netAttack - netIncoming) + 0.75 * (attack - incoming) + 0.25 * (shield - enemyShield)
    + (side.health - opponent.health)
    + handValue - DRAW_VALUE * opponent.hand.length + passiveValue - 0.9 * (opponent.focus - BASE_FOCUS);
}

function hasDiscardPassive(match: SharedMatch, catalog: CombatCatalog): boolean {
  for (const row of match.board) {
    for (const cell of row) {
      if (!cell) continue;
      if (catalog.cards[match.cards[cell.cardId].definitionId].passive?.trigger === 'discard') return true;
    }
  }
  return false;
}

// Forecast a representative random effect without advancing the match's random stream.
const previewRandom = () => 0.5;

export function chooseTurnSearchCommand(match: SharedMatch, catalog: CombatCatalog, seat: MatchSeat = match.activeSeat): MatchCommand {
  const end: MatchCommand = { type: 'end-turn', seat };
  if (match.result || match.activeSeat !== seat) return end;
  if (!match.pendingTarget && !canDrawMatchCard(match, seat) && match.sides[seat].focus < PLAY_FOCUS_COST) return end;

  const draw: MatchCommand = { type: 'draw-card', seat };
  const enemy = seat === 'player' ? 'opponent' : 'player';
  let remaining = MAX_PREVIEWS;
  let bestCommand: MatchCommand | undefined;
  let bestScore = -Infinity;
  let next: SearchNode[] = [];

  function consider(state: SharedMatch, plays: number, firstCommand?: MatchCommand) {
    if (state.pendingTarget) {
      for (const position of getPendingTargetPositions(state, catalog)) {
        const target: MatchCommand = { type: 'select-target', seat, position };
        if (remaining < 2) break;
        remaining -= 1;
        consider(applyMatchCommand(state, target, catalog, previewRandom, 'preview'), plays, firstCommand ?? target);
      }
      return;
    }

    remaining -= Number(!state.result);
    const finished = state.result ? state : applyMatchCommand(state, end, catalog, previewRandom, 'preview');
    const score = scoreTurn(finished, seat, enemy, catalog);
    if (!bestCommand || score > bestScore) {
      bestCommand = firstCommand ?? end;
      bestScore = score;
    }

    const side = state.sides[seat];
    const canDraw = canDrawMatchCard(state, seat);
    if (!finished.result && canDraw && side.hand.length < state.rules.handLimit && score + DRAW_VALUE > bestScore) {
      // Price in an unknown rune and replan after the actual draw.
      bestCommand = firstCommand ?? draw;
      bestScore = score + DRAW_VALUE;
    }
    if (state.result || score === WIN_SCORE) return;

    const canPlay = plays < MAX_PLAYS && side.focus >= PLAY_FOCUS_COST && side.hand.length > 0;
    const overflow = canDraw && side.hand.length === state.rules.handLimit && hasDiscardPassive(state, catalog);
    if (!canPlay && !overflow) return;

    const rank = score + 0.75 * Math.max(0, side.focus - match.sides[seat].focus + plays * PLAY_FOCUS_COST);
    const index = next.findIndex((node) => node.rank < rank);
    const node = { match: state, firstCommand, plays, rank, overflow };
    if (index >= 0) next.splice(index, 0, node);
    else if (next.length < BEAM_WIDTH) next.push(node);
    if (next.length > BEAM_WIDTH) next.pop();
  }

  consider(match, 0);
  while (next.length && remaining >= 2 && bestScore !== WIN_SCORE) {
    const frontier = next;
    next = [];
    for (const node of frontier) {
      if (node.plays < MAX_PLAYS) {
        for (const command of placements(node.match, seat, catalog)) {
          if (remaining < 2 || bestScore === WIN_SCORE) break;
          remaining -= 1;
          consider(applyMatchCommand(node.match, command, catalog, previewRandom, 'preview'), node.plays + 1, node.firstCommand ?? command);
        }
      }
      if (remaining >= 2 && bestScore !== WIN_SCORE && node.overflow) {
        remaining -= 1;
        consider(applyMatchCommand(node.match, draw, catalog, previewRandom, 'preview'), node.plays, node.firstCommand ?? draw);
      }
    }
  }
  return bestCommand ?? chooseSharedOpponentCommand(match, catalog, 1, seat);
}
