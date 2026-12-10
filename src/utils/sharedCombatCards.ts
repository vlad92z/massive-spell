import type { MatchSide } from '../types/sharedCombat';

export function randomIndex(length: number, random: () => number): number {
  const roll = random();
  if (!(roll >= 0 && roll < 1)) throw new Error('Random draws must be in [0, 1)');
  return Math.floor(roll * length);
}

export function shuffleCardIds(cardIds: readonly string[], random: () => number): string[] {
  const ids = [...cardIds];
  for (let index = ids.length - 1; index > 0; index -= 1) {
    const otherIndex = randomIndex(index + 1, random);
    [ids[index], ids[otherIndex]] = [ids[otherIndex], ids[index]];
  }
  return ids;
}

export function drawMatchCard(side: MatchSide, handLimit: number, random: () => number): MatchSide {
  if (side.drawPile.length === 0 && side.discardPile.length === 0) return side;

  const recycle = side.drawPile.length === 0;
  const [cardId, ...drawPile] = recycle ? shuffleCardIds(side.discardPile, random) : side.drawPile;
  const discardPile = recycle ? [] : side.discardPile;
  return side.hand.length < handLimit
    ? { ...side, drawPile, discardPile, hand: [...side.hand, cardId] }
    : { ...side, drawPile, discardPile: [...discardPile, cardId] };
}
