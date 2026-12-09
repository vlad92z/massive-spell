import goblin from '../../../assets/combat/portraits/goblin.jpg';
import golem from '../../../assets/combat/portraits/golem.jpg';
import shade from '../../../assets/combat/portraits/shade.jpg';
import witch from '../../../assets/combat/portraits/witch.jpg';
import type { MonsterId } from '../../../types/game';

export const monsterCombatPortraits = {
  goblin,
  witch,
  shade,
  'golem-lord': golem,
} satisfies Record<MonsterId, string>;
