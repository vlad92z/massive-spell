import type { CardTargetFilter, CastEffect, CombatCardDefinition } from '../types/sharedCombat';
import { STARTER_COMBAT_CATALOG } from './sharedCombatCatalog';

function describeTarget(filter: CardTargetFilter & { adjacent?: boolean }, noun: string) {
  const discipline = STARTER_COMBAT_CATALOG.disciplines.find(({ id }) => id === filter.disciplineId)?.name;
  const owner = filter.owner === 'friendly' ? 'allied' : filter.owner;
  const target = noun && owner === 'enemy'
    ? [discipline, noun === 'runes' ? 'foes' : 'foe']
    : [owner, discipline, noun];
  const bounds = [
    filter.minPower && `${filter.minPower.inclusive ? '≥' : '>'}${filter.minPower.value}P`,
    filter.maxPower && `${filter.maxPower.inclusive ? '≤' : '<'}${filter.maxPower.value}P`,
  ].filter(Boolean).join(', ');
  return [filter.adjacent && 'adj.', ...target, bounds].filter(Boolean).join(' ');
}

export type CombatEffectDescription = string | { action: string; focus: number };

function describeEffect(effect: CastEffect): CombatEffectDescription {
  switch (effect.type) {
    case 'gain-power': return `${effect.amount < 0 ? 'Lose' : 'Gain'} ${Math.abs(effect.amount)} Power${effect.per === 'allied-rune' ? ' per allied rune' : ''}`;
    case 'grant-power': return `Give all ${describeTarget(effect.filter, 'runes')} ${effect.amount} Power`;
    case 'grant-shield': {
      if (effect.target === 'self') return `Gain ${effect.amount} Shield`;
      if (effect.target === 'all-other') return `Give all other runes ${effect.amount} Shield`;
      return `${effect.adjacent ? 'Adjacent ally' : 'Ally'} with least Shield gains ${effect.amount}`;
    }
    case 'change-focus': {
      const loses = effect.amount < 0;
      const action = effect.target === 'both' ? `Both sides ${loses ? 'lose' : 'gain'}`
        : effect.target === 'opponent' ? `Opponent ${loses ? 'loses' : 'gains'}`
          : loses ? 'Lose' : 'Gain';
      return { action, focus: Math.abs(effect.amount) };
    }
    case 'discard-random':
      return `${effect.target === 'opponent' ? 'Foe: ' : ''}Discard ${effect.amount} ${effect.amount === 1 ? 'rune' : 'runes'} at random`;
    case 'heal': return `Heal ${effect.amount} HP`;
    case 'self-damage': return effect.amount === 'consumed-power' ? 'Take its Power as damage' : `Take ${effect.amount} damage`;
    case 'destroy-self': return 'Destroy this rune';
    case 'return': return `Return ${effect.selection === 'random' ? 'random ' : ''}${describeTarget(effect.filter, 'rune')} to hand`;
    case 'destroy': {
      const plural = effect.selection === 'all' || effect.count !== 1;
      const count = effect.selection === 'all' ? 'all'
        : effect.selection === 'random' && effect.count === 1 ? 'random'
          : `${effect.count}${effect.selection === 'random' ? ' random' : ''}`;
      const target = describeTarget(effect.filter ?? {}, plural ? 'runes' : 'rune');
      return `Destroy ${count} ${target}${effect.powerPerDestroyed ? ` · +${effect.powerPerDestroyed} Power each` : ''}`;
    }
  }
}

const passiveLabels = { 'start-turn': 'Start', 'end-turn': 'End', overload: 'Overload', discard: 'On discard' };

export function describeSharedCombatEffects({ consume, cast, passive }: CombatCardDefinition) {
  return {
    consume: consume && (Object.keys(consume).length === 0 ? 'any rune'
      : describeTarget(consume, consume.disciplineId || consume.owner === 'enemy' ? '' : 'rune')),
    cast: cast && describeEffect(cast),
    passive: passive && { trigger: passiveLabels[passive.trigger], text: describeEffect(passive.effect) },
  };
}

function formatEffect(effect: CombatEffectDescription) {
  return typeof effect === 'string' ? effect : `${effect.action} ${effect.focus} Focus`;
}

export function describeSharedCombatCard(card: CombatCardDefinition): string {
  const { power, shield } = card;
  const { consume, cast, passive } = describeSharedCombatEffects(card);
  const stats = `${power} Power${shield ? ` · ${shield} Shield` : ''}`;
  const lines = [stats];
  if (consume) lines.push(`Consume: ${consume}`);
  if (cast) lines.push(formatEffect(cast));
  if (passive) lines.push(`${passive.trigger}: ${formatEffect(passive.text)}`);
  return lines.join('\n');
}
