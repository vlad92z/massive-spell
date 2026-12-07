import { describe, expect, it } from 'vitest';
import { createCombatPreviewDraft, createDraftedCombatPreviewStore, pickCombatPreviewDiscipline } from '../state/stores/combatPreviewStore';
import { createDisciplineDraft, getDraftOptions, pickDiscipline, STANDARD_DRAFT_RULES, type DraftRules } from './disciplineDraft';
import { getLegalPlacementPositions } from './sharedCombat';
import { STARTER_COMBAT_CATALOG } from './sharedCombatCatalog';
import { getPendingTargetPositions } from './sharedCombatEffects';

const burstDraft: DraftRules = {
  quotas: STANDARD_DRAFT_RULES.quotas,
  schedule: [{ seat: 'player', count: 2 }, { seat: 'opponent', count: 3 }, { seat: 'player', count: 1 }],
};

const starterIds = STARTER_COMBAT_CATALOG.disciplines.map(({ id }) => id);

function completePreviewDraft(monster: Parameters<typeof createCombatPreviewDraft>[0], rules?: DraftRules) {
  let session = createCombatPreviewDraft(monster, rules);
  for (let pick = 0; pick < 3 && session.draft.activeSeat; pick += 1) {
    session = pickCombatPreviewDiscipline(session, getDraftOptions(session.draft, 'player')[0]);
  }
  return session;
}

describe('Discipline draft', () => {
  it.each([STANDARD_DRAFT_RULES, burstDraft])('deals two legal 15-card decks with each supported schedule', (rules) => {
    const initial = createCombatPreviewDraft('goblin', rules);
    expect(() => createDraftedCombatPreviewStore(initial)).toThrow('Finish the Discipline draft');
    const first = pickCombatPreviewDiscipline(initial, 'fire');
    expect(first.draft.picked.opponent).toHaveLength(rules === burstDraft ? 0 : 1);
    const drafted = completePreviewDraft('goblin', rules);
    expect(drafted.draft.activeSeat).toBeNull();
    expect(new Set([...drafted.draft.picked.player, ...drafted.draft.picked.opponent]).size).toBe(6);
    const { match } = createDraftedCombatPreviewStore(drafted).getState();
    expect(match.activeSeat).toBe('player');
    const catalog = STARTER_COMBAT_CATALOG.cards;
    for (const side of Object.values(match.sides)) {
      const ids = [...side.hand, ...side.drawPile];
      expect(ids).toHaveLength(15);
      for (const picked of side.draftedDisciplines) {
        expect(ids.filter((id) => catalog[match.cards[id].definitionId as keyof typeof catalog].disciplineId === picked)).toHaveLength(5);
      }
    }
  });

  it('rejects a 1/2/2/1/1 schedule against two three-pick quotas', () => {
    expect(() => createDisciplineDraft({ player: starterIds, opponent: starterIds }, {
      quotas: STANDARD_DRAFT_RULES.quotas,
      schedule: [1, 2, 2, 1, 1].map((count, index) => ({ seat: index % 2 === 0 ? 'player' : 'opponent', count })),
    })).toThrow('quota');
  });

  it('locks a shared Discipline while leaving the other roster’s exclusive options available', () => {
    const draft = createDisciplineDraft({ player: ['a', 'b', 'c', 'd', 'e', 'f'], opponent: ['a', 'b', 'x', 'y', 'z', 'w'] });
    const picked = pickDiscipline(draft, 'player', 'a');
    expect(getDraftOptions(picked, 'opponent')).toEqual(['b', 'x', 'y', 'z', 'w']);
    expect(pickDiscipline(picked, 'opponent', 'a')).toBe(picked);
    expect(pickDiscipline(picked, 'player', 'b')).toBe(picked);
  });

  it('reserves the Witch’s Wind pick, skips its draft slot, and blocks Lightning for the player', () => {
    const initial = createCombatPreviewDraft('witch');
    expect(initial.draft.picked.opponent).toEqual(['wind']);
    expect(getDraftOptions(initial.draft, 'player')).toEqual(['fire', 'frost', 'void', 'life']);
    expect(pickCombatPreviewDiscipline(initial, 'lightning')).toBe(initial);
    const first = pickCombatPreviewDiscipline(initial, 'fire');
    expect(first.draft.activeSeat).toBe('player');
    expect(first.draft.picked.opponent).toEqual(['wind']);
    expect(completePreviewDraft('witch').draft.picked.opponent).toHaveLength(3);
  });

  it('rejects a pick that strands the other seat and detects impossible encounters at setup', () => {
    const pools = { player: ['a', 'b', 'c', 'd', 'e', 'f'], opponent: ['d', 'e', 'f', 'x', 'y', 'z'] };
    const blocked = { opponent: ['x', 'y', 'z'] };
    const draft = createDisciplineDraft(pools, STANDARD_DRAFT_RULES, { blocked });
    expect(getDraftOptions(draft, 'player')).toEqual(['a', 'b', 'c']);
    expect(pickDiscipline(draft, 'player', 'd')).toBe(draft);
    expect(() => createDisciplineDraft(pools, STANDARD_DRAFT_RULES, { blocked, forced: { player: ['d'] } })).toThrow('no legal draft completion');
  });

  it.each(['goblin', 'witch', 'shade', 'golem-lord'] as const)('can finish the %s encounter draft and deal its configured health', (id) => {
    const session = completePreviewDraft(id);
    const { match } = createDraftedCombatPreviewStore(session).getState();
    expect(match.sides.opponent.health).toBe(session.opponent.maxHealth);
    expect(Object.values(match.cards)).toHaveLength(30);
  });

  it('reproduces opponent plays and event order through a full match with the same seed', () => {
    const drafted = completePreviewDraft('golem-lord');
    const catalog = STARTER_COMBAT_CATALOG;
    function playMatch(seed: number) {
      const store = createDraftedCombatPreviewStore(drafted, seed, { firstSeat: 'opponent' });
      expect(store.getState().match.combatLog[0]?.seat).toBe('opponent');
      for (let actions = 0; actions < 500 && !store.getState().match.result; actions += 1) {
        const { match, dispatch } = store.getState();
        if (match.pendingTarget) {
          dispatch({ type: 'select-target', seat: 'player', position: getPendingTargetPositions(match, catalog)[0] });
          continue;
        }
        const cardId = match.sides.player.hand.find((id) => getLegalPlacementPositions(match, 'player', id, catalog).length > 0);
        if (cardId) {
          const [position] = getLegalPlacementPositions(match, 'player', cardId, catalog);
          dispatch({ type: 'place-card', seat: 'player', cardId, position });
        } else dispatch({ type: 'end-turn', seat: 'player' });
      }
      const { match } = store.getState();
      expect(match.result).not.toBeNull();
      expect(match.combatLog.some(({ seat, action }) => seat === 'opponent' && action === 'place-card')).toBe(true);
      return match;
    }
    expect(playMatch(42)).toEqual(playMatch(42));
  });
});
