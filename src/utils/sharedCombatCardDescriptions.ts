import type { CardTargetFilter, CastEffect, CombatCardDefinition } from '../types/sharedCombat';
import { STARTER_COMBAT_CATALOG } from './sharedCombatCatalog';

function describeTarget(filter: CardTargetFilter & { adjacent?: boolean }, noun = 'rune') {
  const discipline = STARTER_COMBAT_CATALOG.disciplines.find(({ id }) => id === filter.disciplineId)?.name;
  const bounds = [
    filter.minPower && `Power ${filter.minPower.inclusive ? '≥' : '>'} ${filter.minPower.value}`,
    filter.maxPower && `Power ${filter.maxPower.inclusive ? '≤' : '<'} ${filter.maxPower.value}`,
  ].filter(Boolean).join(', ');
  return [filter.adjacent && 'adjacent', filter.owner, discipline, `${noun}${bounds ? ` (${bounds})` : ''}`].filter(Boolean).join(' ');
}

function describeEffect(effect: CastEffect): string {
  switch (effect.type) {
    case 'gain-power': return `${effect.amount < 0 ? 'Lose' : 'Gain'} ${Math.abs(effect.amount)} Power.`;
    case 'grant-shield': {
      const target = effect.target === 'self' ? 'this rune' : `the ${effect.adjacent ? 'adjacent ' : ''}friendly rune with the least Shield`;
      return `Give ${effect.amount} Shield to ${target}.`;
    }
    case 'change-focus': {
      const focus = `${Math.abs(effect.amount)} Focus`;
      const loses = effect.amount < 0;
      if (effect.target === 'both') return `Both sides ${loses ? 'lose' : 'gain'} ${focus}.`;
      return effect.target === 'opponent'
        ? `Opponent ${loses ? 'loses' : 'gains'} ${focus}.`
        : `${loses ? 'Lose' : 'Gain'} ${focus}.`;
    }
    case 'discard-random':
      return `${effect.target === 'opponent' ? 'Opponent discards' : 'Discard'} ${effect.amount} random ${effect.amount === 1 ? 'rune' : 'runes'}.`;
    case 'heal': return `Heal ${effect.amount} HP.`;
    case 'self-damage': return `Take ${effect.amount} damage.`;
    case 'return': return `Return one ${describeTarget(effect.filter)} to its owner's hand.`;
    case 'destroy': {
      const count = effect.selection === 'all' ? 'all' : `${effect.count}${effect.selection === 'random' ? ' random' : ''}`;
      const noun = effect.selection === 'all' || effect.count !== 1 ? 'runes' : 'rune';
      const target = describeTarget(effect.filter ?? {}, noun);
      return `Destroy ${count} ${target}.${effect.powerPerDestroyed ? ` +${effect.powerPerDestroyed} Power each.` : ''}`;
    }
  }
}

const passiveLabels = { 'start-turn': 'Start of turn', 'end-turn': 'End of turn', overload: 'Overload' };

export function describeSharedCombatEffects({ consume, cast, passive }: CombatCardDefinition) {
  return {
    consume: consume && `${consume.owner === 'enemy' ? 'an' : 'a'} ${describeTarget(consume)}. Absorb its Power.`,
    cast: cast && describeEffect(cast),
    passive: passive && { trigger: passiveLabels[passive.trigger], text: describeEffect(passive.effect) },
  };
}

export function describeSharedCombatCard(card: CombatCardDefinition): string {
  const { power, shield } = card;
  const { consume, cast, passive } = describeSharedCombatEffects(card);
  const stats = `${power} Power${shield ? ` · ${shield} Shield` : ''}`;
  const lines = [stats];
  if (consume) lines.push(`Consume ${consume}`);
  if (cast) lines.push(cast);
  if (passive) lines.push(`${passive.trigger} · ${passive.text}`);
  return lines.join('\n');
}
