import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import type { MonsterId } from '../../../types/game';
import type { CharacterRoster, SharedMatch } from '../../../types/sharedCombat';
import {
  createCombatPreviewDraft, createDraftedCombatPreviewStore, pickCombatPreviewDiscipline,
} from '../../../state/stores/combatPreviewStore';
import { getDraftOptions } from '../../../utils/disciplineDraft';
import { describeDraftRestrictions, disciplineName } from '../../../utils/draftDescriptions';
import { MONSTER_CATALOG } from '../../../utils/monsterCatalog';
import { describeSharedCombatCard } from '../../../utils/sharedCombatCardDescriptions';
import { SHARED_COMBAT_CATALOG } from '../../../utils/sharedCombatCatalog';
import { CombatPreview } from './CombatPreview';

const cardDefinitions: Record<string, (typeof SHARED_COMBAT_CATALOG.cards)[keyof typeof SHARED_COMBAT_CATALOG.cards]> = SHARED_COMBAT_CATALOG.cards;
const arrows: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 };

export function CombatPreviewDraft({ initialEncounter = 'goblin', roster, onMatchEnded, seed }: {
  initialEncounter?: MonsterId;
  roster?: CharacterRoster;
  onMatchEnded?: (match: SharedMatch) => void;
  seed?: number;
}) {
  const [session, setSession] = useState(() => createCombatPreviewDraft(initialEncounter, undefined, roster));
  const [battle, setBattle] = useState<ReturnType<typeof createDraftedCombatPreviewStore> | null>(null);
  const choicesRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const advanceFocus = useRef(false);
  const { draft, monster, player, opponent } = session;
  const legal = getDraftOptions(draft, 'player');
  const restrictions = describeDraftRestrictions(draft);

  useEffect(() => {
    if (!advanceFocus.current) return;
    advanceFocus.current = false;
    if (draft.activeSeat === null) startRef.current?.focus();
    else choicesRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [draft]);

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const offset = arrows[event.key];
    if (!offset) return;
    event.preventDefault();
    const buttons = choicesRef.current?.querySelectorAll<HTMLButtonElement>('button');
    if (!buttons) return;
    for (let target = index + offset; target >= 0 && target < buttons.length; target += offset) {
      if (Math.abs(offset) === 1 && Math.floor(target / 3) !== Math.floor(index / 3)) return;
      if (!buttons[target].disabled) {
        buttons[target].focus();
        return;
      }
    }
  }

  if (battle) return <CombatPreview initialStore={battle} onMatchEnded={onMatchEnded} onNewDraft={() => {
    setSession(createCombatPreviewDraft(monster.id));
    setBattle(null);
  }} />;

  return (
    <main className="flex h-full flex-col gap-4 overflow-auto px-8 py-6 text-[#fff8d8]">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-pixel text-2xl">Discipline Draft</h1>
        {!onMatchEnded && <label className="flex items-center gap-2">
          Encounter
          <select value={monster.id} onChange={(event) => setSession(createCombatPreviewDraft(event.currentTarget.value as MonsterId))}
            className="border border-[#7c735a] bg-[#202827] px-2 py-1">
            {Object.values(MONSTER_CATALOG).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>}
        {!onMatchEnded && <Link to="/solo?combat-preview=adventure" className="pixel-button pixel-button--utility pixel-button--compact w-auto">Adventure Preview</Link>}
        <Link to="/solo" replace className="pixel-button pixel-button--utility pixel-button--compact w-auto">Back to Adventure</Link>
      </header>

      <section className="pixel-panel flex flex-wrap justify-between gap-5 px-5 py-3" aria-label="Encounter draft rules">
        <div>
          <h2 className="font-pixel">{monster.name} · {opponent.maxHealth} HP</h2>
          <p className="capitalize">{monster.sharedCombat.difficulty}</p>
        </div>
        <div>
          <p>Pick {draft.rules.quotas.player} Disciplines for a {draft.rules.quotas.player * 5}-card deck.</p>
          <ul>{restrictions.map((text) => <li key={text} className="text-[#f2c14e]">{text}</li>)}</ul>
        </div>
        <div role="status">
          <p>You · {draft.picked.player.map(disciplineName).join(', ') || 'No picks yet'}</p>
          <p>{monster.name} · {draft.picked.opponent.map(disciplineName).join(', ') || 'No picks yet'}</p>
        </div>
      </section>

      <div ref={choicesRef} className="grid grid-cols-3 gap-4" aria-label="Available Disciplines">
        {player.disciplines.map(({ disciplineId, cards }, index) => {
          const enabled = legal.includes(disciplineId);
          const status = draft.forced.player.includes(disciplineId) ? 'Your forced pick'
            : draft.picked.player.includes(disciplineId) ? 'Your pick'
            : draft.forced.opponent.includes(disciplineId) ? `Reserved for ${monster.name}`
            : draft.picked.opponent.includes(disciplineId) ? `Picked by ${monster.name}`
            : draft.blocked.player.includes(disciplineId) ? 'Blocked by encounter'
            : enabled ? 'Pick Discipline' : draft.activeSeat ? 'Would leave no legal draft' : 'Draft complete';
          return (
            <button key={disciplineId} type="button" disabled={!enabled}
              className="pixel-game-panel p-4 text-left enabled:cursor-pointer enabled:hover:border-[#f2c14e] focus-visible:outline-4 focus-visible:outline-[#f2c14e] disabled:opacity-65"
              aria-label={`${disciplineName(disciplineId)} · ${status}`}
              onKeyDown={(event) => moveFocus(event, index)}
              onClick={() => {
                advanceFocus.current = true;
                setSession((current) => pickCombatPreviewDiscipline(current, disciplineId));
              }}>
              <span className="flex items-baseline justify-between gap-2">
                <span className="font-pixel text-lg">{disciplineName(disciplineId)}</span>
                <span className="text-sm text-[#f2c14e]">{status}</span>
              </span>
              <span className="mt-2 block space-y-1">
                {cards.map(({ id, definitionId }) => (
                  <span key={id} className="block border-t border-[#7c735a]/50 pt-1 text-sm">
                    <strong>{cardDefinitions[definitionId].name}</strong> · {describeSharedCombatCard(cardDefinitions[definitionId]).replaceAll('\n', ' · ')}
                  </span>
                ))}
              </span>
            </button>
          );
        })}
      </div>

      {draft.activeSeat === null && (
        <button ref={startRef} type="button" className="pixel-button pixel-button--primary self-center"
          onClick={() => setBattle(createDraftedCombatPreviewStore(session, seed))}>Start Match</button>
      )}
    </main>
  );
}
