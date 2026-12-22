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

export type CombatEffectDescription = string | { action: string; stat: 'focus' | 'shield'; amount: number };

function describeShieldGain(amount: number): CombatEffectDescription {
  return { action: 'Gain', stat: 'shield', amount };
}

function describeEffect(effect: CastEffect): CombatEffectDescription {
  switch (effect.type) {
    case 'gain-power': {
      const action = effect.amount < 0 ? 'Lose' : 'Gain';
      const count = effect.per === 'shielded-rune' ? ' for every rune with Shield'
        : effect.per === 'allied-rune' ? ' per allied rune' : effect.per === 'adjacent-rune' ? ' per adjacent rune' : '';
      return `${action} ${Math.abs(effect.amount)} Power${count}`;
    }
    case 'grant-power': return `Give all ${describeTarget(effect.filter, 'runes')} ${effect.amount} Power`;
    case 'grant-shield':
      if ('filter' in effect && effect.filter?.adjacent && Object.keys(effect.filter).length === 1) return `Give all adjacent runes ${effect.amount} Shield`;
      if ('filter' in effect && effect.filter) return `Give all ${describeTarget(effect.filter, 'runes')} ${effect.amount} Shield`;
      if ('per' in effect && effect.per === 'shielded-rune') return `Gain ${effect.amount} Shield for every rune with Shield`;
      return effect.amount === 'consumed-power' ? "Gain Shield equal to the consumed rune's Power" : describeShieldGain(effect.amount);
    case 'change-focus': {
      const loses = effect.amount < 0;
      const action = effect.target === 'both' ? `Everybody ${loses ? 'loses' : 'gains'}`
        : effect.target === 'opponent' ? `Opponent ${loses ? 'loses' : 'gains'}`
          : loses ? 'Lose' : 'Gain';
      return { action, stat: 'focus', amount: Math.abs(effect.amount) };
    }
    case 'draw-runes':
      return `${effect.target === 'both' ? 'Both sides draw' : effect.target === 'opponent' ? 'Opponent draws' : 'Draw'} ${effect.amount} ${effect.amount === 1 ? 'rune' : 'runes'}`;
    case 'discard-random':
      return `${effect.target === 'both' ? 'Everybody discards' : effect.target === 'opponent' ? 'Foe: Discard' : 'Discard'} ${effect.amount} ${effect.amount === 1 ? 'rune' : 'runes'} at random${effect.target === 'both' ? '.' : ''}`;
    case 'heal': return effect.amount === 'source-stats' ? "Restore Health equal to this rune's Power + Shield" : effect.amount === 'source-power' ? "Restore Health equal to this rune's Power" : effect.per === 'adjacent-rune' ? `Restore ${effect.amount} Health for every adjacent rune` : effect.per === 'allied-rune' ? `Restore ${effect.amount} Health for every friendly rune` : effect.target === 'both' ? `Everybody restores ${effect.amount} Health` : `Restore ${effect.amount} Health`;
    case 'power-per-adjacent-self-damage': return 'Gain 1 Power for every adjacent rune. Lose that much Health';
    case 'power-per-ally-self-damage': return 'Gain 1 Power per friendly rune. Lose Health equal to the Power gained';
    case 'scorch-fire': return 'Adjacent runes gain 1 Power. Lose 1 Health for each adjacent rune';
    case 'return-highest-enemy': return 'Return the enemy rune with the highest Power';
    case 'self-damage': return effect.amount === 'consumed-power' ? 'Lose Health equal to its Power' : effect.amount === 'source-stats' ? "Lose Health equal to this rune's Power + Shield" : effect.amount === 'source-power' ? "Lose Health equal to this rune's Power" : `Lose ${effect.amount} Health`;
    case 'destroy-lowest-power': return 'Destroy the rune with the lowest Power';
    case 'return-self': return 'Return this to your hand';
    case 'destroy-self': return 'Destroy this rune';
    case 'return': if (effect.selection !== 'random' && Object.keys(effect.filter).length === 0) return 'Return a rune';
      return `Return ${effect.selection === 'random' ? 'random ' : ''}${describeTarget(effect.filter, 'rune')} to hand`;
    case 'destroy': {
      if (effect.selection === 'all' && effect.filter?.adjacent && Object.keys(effect.filter).length === 1) return 'Destroy all adjacent runes';
      if (effect.selection === 'manual' && effect.count === 1 && !effect.filter) return effect.selfDamageTargetPower
        ? `Destroy a rune. Lose Health equal to its Power${effect.selfDamageTargetShield ? ' + Shield' : ''}` : 'Destroy a rune';
      const plural = effect.selection === 'all' || effect.count !== 1;
      const count = effect.selection === 'all' ? 'all'
        : effect.selection === 'random' && effect.count === 1 ? 'random'
          : `${effect.count}${effect.selection === 'random' ? ' random' : ''}`;
      const target = describeTarget(effect.filter ?? {}, plural ? 'runes' : 'rune');
      return `Destroy ${count} ${target}${effect.powerPerDestroyed ? ` · +${effect.powerPerDestroyed} Power each` : ''}`;
    }
  }
}

const passiveLabels = { 'start-turn': 'Start', 'end-turn': 'End', overload: 'Overload', discard: 'Discard', 'shielded-play': 'When a rune with Shield is played', 'life-destroyed': 'When a Life rune is destroyed', 'friendly-play': 'When you play a rune' };

export function describeSharedCombatEffects({ consume, cast, passive }: CombatCardDefinition) {
  const castEffects: CombatEffectDescription[] = [];
  if (cast) castEffects.push(describeEffect(cast));

  return {
    consume: consume && (Object.keys(consume).length === 0 ? 'a rune'
      : `a ${[consume.owner, STARTER_COMBAT_CATALOG.disciplines.find(({ id }) => id === consume.disciplineId)?.name, 'rune'].filter(Boolean).join(' ')}`),
    castEffects,
    passive: passive && { trigger: passiveLabels[passive.trigger], text: describeEffect(passive.effect) },
  };
}

function formatEffect(effect: CombatEffectDescription) {
  if (typeof effect === 'string') return effect;
  const stat = effect.stat === 'focus' ? 'Focus' : 'Shield';
  return `${effect.action} ${effect.amount} ${stat}`;
}

export function describeSharedCombatCard(card: CombatCardDefinition): string {
  const { consume, castEffects, passive } = describeSharedCombatEffects(card);
  const lines = [`${card.power} Power · ${card.shield} Shield`];
  if (consume) lines.push(`Consume ${consume}`);
  lines.push(...castEffects.map(formatEffect));
  if (passive) lines.push(`${passive.trigger}: ${formatEffect(passive.text)}`);
  return lines.join('\n');
}
