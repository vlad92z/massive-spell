/** Post-victory, enemy-specific single-rune reward helpers. */

import type { DeckDraftOffer, DeckDraftState, Enemy, Rune } from '../types/game';
import type { CharacterRoster, CombatCardDefinition } from '../types/sharedCombat';
import { CARD_DEFINITIONS, type CardName } from './cardCatalog';
import { getMonsterDefinition } from './monsterCatalog';
import { createRuneFromCardName } from './runeEffects';
import { ADVENTURE_REWARD_CARD_IDS, SHARED_COMBAT_CATALOG } from './sharedCombatCatalog';
import { shuffleCardIds } from './sharedCombatCards';

function randomUniqueTemplates(templates: readonly CardName[], count: number, random: () => number): CardName[] {
  const pool = [...templates];
  const selected: CardName[] = [];
  while (pool.length > 0 && selected.length < count) {
    selected.push(pool.splice(Math.floor(random() * pool.length), 1)[0]!);
  }
  return selected;
}

export function createDeckDraftState(
  ownerId: string,
  enemy: Enemy | null,
  random: () => number = Math.random,
  arcaneDustReward: number = 0,
): DeckDraftState {
  const templates = enemy ? getMonsterDefinition(enemy.id)?.rewardCardNames ?? [] : [];
  const offers = randomUniqueTemplates(templates, 3, random).map((template, index) => ({
    id: `${ownerId}-reward-${CARD_DEFINITIONS[template].templateId}-${index}`,
    ownerId,
    rune: createRuneFromCardName({ id: `${ownerId}-reward-rune-${CARD_DEFINITIONS[template].templateId}-${index}`, cardName: template }),
  }));

  return { offers, selectedOffer: null, arcaneDustReward };
}

export function mergeDeckWithOffer(deck: Rune[], selectedOffer: DeckDraftOffer): Rune[] {
  return [...deck, selectedOffer.rune];
}

const definitions: Readonly<Record<string, CombatCardDefinition>> = SHARED_COMBAT_CATALOG.cards;

export function createAdventureRewardOffers(
  roster: CharacterRoster, draftedDisciplines: readonly string[], override: readonly string[] | undefined, random: () => number,
): string[] {
  const disciplines = new Set(roster.disciplines.map(({ disciplineId }) => disciplineId));
  if (override) {
    if (override.length === 0) return [];
    const eligible = [...new Set(override)].filter((id) => disciplines.has(definitions[id]?.disciplineId));
    if (eligible.length) return shuffleCardIds(eligible, random).slice(0, 3);
  }
  return [...new Set(draftedDisciplines)].filter((id) => disciplines.has(id)).slice(0, 3).flatMap((disciplineId) =>
    shuffleCardIds(ADVENTURE_REWARD_CARD_IDS.filter((id) => definitions[id].disciplineId === disciplineId), random).slice(0, 1),
  );
}

export function swapAdventureReward(
  roster: CharacterRoster, offers: readonly string[], rewardId: string, replacementId: string,
): CharacterRoster {
  const reward = definitions[rewardId];
  if (!reward || !offers.includes(rewardId)) return roster;
  const group = roster.disciplines.find(({ disciplineId }) => disciplineId === reward.disciplineId);
  if (!group?.cards.some(({ id }) => id === replacementId)) return roster;
  return { ...roster, disciplines: roster.disciplines.map((discipline) => discipline === group ? {
    ...group, cards: group.cards.map((card) => card.id === replacementId ? { ...card, definitionId: rewardId } : card),
  } : discipline) };
}
