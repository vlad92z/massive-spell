import { describe, expect, it } from 'vitest';
import type { MatchSeat, SharedMatch } from '../types/sharedCombat';
import { createBalanceMatch, summarizeBalance } from './balanceMetrics';
import { applyMatchCommand, createSharedMatch } from './sharedCombat';
import { createStarterRoster, SHARED_COMBAT_CATALOG } from './sharedCombatCatalog';

const catalog = {
  ...SHARED_COMBAT_CATALOG,
  cards: {
    ...SHARED_COMBAT_CATALOG.cards,
    rimeguard: { ...SHARED_COMBAT_CATALOG.cards.rimeguard, power: 4, shield: 4 },
    sprout: {
      ...SHARED_COMBAT_CATALOG.cards.sprout, power: 4, shield: 0,
      passive: { trigger: 'end-turn', effect: { type: 'gain-power', amount: 2 } },
    },
  },
} as const;

function place(match: SharedMatch, seat: MatchSeat, definitionId: string, column: number) {
  const side = match.sides[seat];
  const cardId = [...side.hand, ...side.drawPile].find((id) => match.cards[id].definitionId === definitionId)!;
  const staged = side.hand.includes(cardId) ? match : {
    ...match,
    sides: { ...match.sides, [seat]: {
      ...side, hand: [cardId, ...side.hand.slice(1)], drawPile: side.drawPile.map((id) => id === cardId ? side.hand[0] : id),
    } },
  };
  return applyMatchCommand(staged, { type: 'place-card', seat, cardId, position: { row: 0, column } }, catalog, () => 0.5);
}

function decisiveTurn() {
  const initial = createSharedMatch({
    player: { roster: createStarterRoster('Player', 75), draftedDisciplines: ['fire', 'life', 'void'] },
    opponent: { roster: createStarterRoster('Opponent', 2), draftedDisciplines: ['frost', 'lightning', 'wind'] },
  }, catalog, () => 0.5, { firstSeat: 'opponent' });
  const shieldPlaced = place(initial, 'opponent', 'rimeguard', 0);
  const playerTurn = applyMatchCommand(shieldPlaced, { type: 'end-turn', seat: 'opponent' }, catalog, () => 0.5);
  const attackerPlaced = place(playerTurn, 'player', 'sprout', 1);
  return applyMatchCommand(attackerPlaced, { type: 'end-turn', seat: 'player' }, catalog, () => 0.5);
}

const identity = { id: 'balance-test', source: 'playtest', catalogVersion: 'test', seed: 1, encounter: null } as const;

describe('balance metrics', () => {
  it('records current attack Power after End Passives, Shield, actual HP damage and the ending turn', () => {
    const record = createBalanceMatch(decisiveTurn(), catalog, identity);
    expect(record).toMatchObject({ completeAttackData: true, turns: 2, result: { winner: 'player' } });
    expect(record?.sides.player.attackHealthDamage).toBe(2);
    expect(record?.sides.player.runes).toMatchObject([{ definitionId: 'sprout', plays: 1, attackPower: 6 }]);
    expect(record?.sides.opponent.shieldAbsorbed).toBe(4);
    expect(record?.sides.opponent.runes).toMatchObject([{ definitionId: 'rimeguard', plays: 1, shieldAbsorbed: 0, shieldBroken: 0, destroyed: 0 }]);
  });

  it('includes older saves in match counts without diluting attack Power per play', () => {
    const match = decisiveTurn();
    const older = {
      ...match,
      combatLog: match.combatLog.map((entry) => ({
        ...entry,
        events: entry.events.map((event) => event.type === 'attack-committed' ? { ...event, contributors: undefined } : event),
      })),
    };
    const current = createBalanceMatch(match, catalog, identity)!;
    const legacy = createBalanceMatch(older, catalog, { ...identity, id: 'legacy' })!;
    const summary = summarizeBalance([current, legacy], ['player']);

    expect(legacy.completeAttackData).toBe(false);
    expect(summary.combinations).toMatchObject([{ matches: 2, wins: 2, averageTurns: 2, medianTurns: 2 }]);
    expect(summary.runes).toMatchObject([{ plays: 2, attackPower: 6, attackSamples: 1 }]);
  });
});
