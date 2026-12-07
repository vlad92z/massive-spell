const STATIC_CW_ROTATION = 2;
const CARD_MAX_ROTATION = 6;

export function getHandCardRotation(total: number, index: number): number {
  if (total <= 1) return STATIC_CW_ROTATION;

  const leftCount = Math.floor(total / 2);
  const rightCount = total - leftCount;
  if (index < leftCount) {
    return -CARD_MAX_ROTATION * (leftCount - index) / (leftCount + 1);
  }
  return CARD_MAX_ROTATION * (index - leftCount + 1) / (rightCount + 1);
}
