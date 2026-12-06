import type { Rune, ScoringWall, WallPosition } from '../types/game';
import type { CombatLogEvent, MatchSeat, SharedMatch } from '../types/sharedCombat';
import { removeRuneAtPosition } from './runeRemoval';

export function allocateSharedBoardShields(match: SharedMatch, defender: MatchSeat, damage: number) {
  let remainingDamage = Math.max(0, damage);
  const absorptions: Extract<CombatLogEvent, { type: 'shield-absorbed' }>[] = [];

  for (let row = 0; row < match.board.length && remainingDamage > 0; row += 1) {
    const cells = match.board[row];
    for (let column = 0; column < cells.length && remainingDamage > 0; column += 1) {
      const card = cells[column];
      if (!card || card.shield <= 0 || match.cards[card.cardId].owner !== defender) continue;

      const amount = Math.min(card.shield, remainingDamage);
      remainingDamage -= amount;
      absorptions.push({
        type: 'shield-absorbed', cardId: card.cardId, position: { row, column }, amount, shieldLeft: card.shield - amount,
      });
    }
  }

  return { absorptions, remainingDamage };
}

export interface ShieldDamageResult {
  wall: ScoringWall;
  absorbedDamage: number;
  remainingDamage: number;
  removedRuneIds: string[];
  removedRunes: Rune[];
}

export function addShieldToWallCell(
  wall: ScoringWall,
  position: WallPosition | null | undefined,
  amount: number,
): ScoringWall {
  const normalizedAmount = Math.max(0, amount);
  const cell = position ? wall[position.row]?.[position.col] : null;
  if (!cell?.id || normalizedAmount === 0) return wall;

  const nextWall = wall.map((row) => [...row]);
  nextWall[position!.row][position!.col] = {
    ...cell,
    shield: (cell.shield ?? 0) + normalizedAmount,
  };
  return nextWall;
}

export function applyDamageToShieldedWall(wall: ScoringWall, damage: number): ShieldDamageResult {
  let nextWall = wall;
  let remainingDamage = Math.max(0, damage);
  let absorbedDamage = 0;
  const removedRuneIds: string[] = [];
  const removedRunes: Rune[] = [];

  for (let row = 0; row < wall.length && remainingDamage > 0; row += 1) {
    for (let col = 0; col < (nextWall[row]?.length ?? 0) && remainingDamage > 0; col += 1) {
      const cell = nextWall[row]?.[col];
      const currentShield = cell?.shield ?? 0;
      if (!cell?.id || currentShield <= 0) continue;

      const absorbed = Math.min(currentShield, remainingDamage);
      absorbedDamage += absorbed;
      remainingDamage -= absorbed;

      if (absorbed === currentShield) {
        const removal = removeRuneAtPosition(nextWall, { row, col });
        nextWall = removal.wall;
        if (removal.removedRune) {
          removedRuneIds.push(removal.removedRune.id);
          removedRunes.push(removal.removedRune);
        }
      } else {
        nextWall = nextWall.map((wallRow) => [...wallRow]);
        nextWall[row]![col] = { ...cell, shield: currentShield - absorbed };
      }
    }
  }

  return { wall: nextWall, absorbedDamage, remainingDamage, removedRuneIds, removedRunes };
}
