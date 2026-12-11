import { useEffect, useRef, useState } from 'react';
import { useClickSound } from '../../../hooks/useClickSound';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import type { CharacterRoster, CombatCatalog } from '../../../types/sharedCombat';
import type { DisciplineDraft } from '../../../utils/disciplineDraft';
import type { MonsterDefinition } from '../../../utils/monsterCatalog';
import { getDraftOptions } from '../../../utils/disciplineDraft';
import { disciplineName } from '../../../utils/draftDescriptions';
import { SHARED_COMBAT_CATALOG, STARTER_CARD_MEDIA } from '../../../utils/sharedCombatCatalog';
import { DEFAULT_MATCH_RULES } from '../../../utils/sharedCombatQueries';
import type { CombatRequestState } from '../hooks/useGameSession';
import { CombatantPanel } from './CombatantPanel';
import { CombatHand } from './CombatHand';
import { CombatRequestNotice } from './CombatRequestNotice';
import { DisciplineRuneArt } from './DisciplineRuneArt';
import './CombatScene.css';
import './DisciplineDraftView.css';

const arrows: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 };
const cardDefinitions: CombatCatalog['cards'] = SHARED_COMBAT_CATALOG.cards;
const cardMedia: Readonly<Record<string, { cardImageSrc: string }>> = STARTER_CARD_MEDIA;

function DisciplineArtwork({ discipline }: { discipline: string }) {
  const card = Object.values(cardDefinitions).find((entry) => entry.disciplineId === discipline && cardMedia[entry.id]);
  return card ? <img className="discipline-draft__image" src={cardMedia[card.id].cardImageSrc} alt="" />
    : <DisciplineRuneArt discipline={discipline} />;
}

function DraftPicks({ picks, quota }: { picks: readonly string[]; quota: number }) {
  return (
    <ul className="discipline-draft__picks" aria-label="Draft slots">
      {Array.from({ length: quota }, (_, index) => {
        const pick = picks[index];
        const label = pick ? disciplineName(pick) : 'Empty draft slot';
        return (
          <li key={index} className="discipline-draft__slot combat-slate-socket" title={pick ? label : undefined}>
            {pick && <DisciplineArtwork discipline={pick} />}
            <span className="sr-only">{label}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function DisciplineDraftView({ draft, roster, monster, onPick, onStart, actions, request }: {
  draft: DisciplineDraft;
  roster: CharacterRoster;
  monster: MonsterDefinition;
  onPick: (disciplineId: string) => void;
  onStart: () => void;
  actions: ReactNode;
  request?: CombatRequestState;
}) {
  const playClick = useClickSound();
  const [hoveredDiscipline, setHoveredDiscipline] = useState<string | null>(null);
  const [focusedDiscipline, setFocusedDiscipline] = useState<string | null>(null);
  const choicesRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const advanceFocus = useRef(true);
  const legal = getDraftOptions(draft, 'player');
  const locked = !!request && request.status !== 'idle';
  const preview = roster.disciplines.find(({ disciplineId }) => disciplineId === (hoveredDiscipline ?? focusedDiscipline));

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
        setHoveredDiscipline(null);
        buttons[target].focus();
        return;
      }
    }
  }

  return (
    <main className="combat-screen discipline-draft" aria-label="Discipline Draft" style={{
      '--board-columns': DEFAULT_MATCH_RULES.columns, '--board-rows': DEFAULT_MATCH_RULES.rows,
    } as CSSProperties}>
      <header className="combat-toolbar">{actions}</header>

      <div className="combat-field">
        <div className="combat-sidebar combat-player">
          <CombatantPanel label="Player" name={roster.name}>
            <DraftPicks picks={draft.picked.player} quota={draft.rules.quotas.player} />
          </CombatantPanel>
          {locked && <div className="combat-messages"><CombatRequestNotice request={request} /></div>}
        </div>
        <div className="discipline-draft__stage">
          <div ref={choicesRef} className="discipline-draft__choices" role="group" aria-label="Disciplines">
            {draft.pools.player.map((disciplineId, index) => {
              const enabled = legal.includes(disciplineId);
              const owner = draft.picked.player.includes(disciplineId) ? 'player'
                : draft.picked.opponent.includes(disciplineId) ? 'opponent' : undefined;
              const name = disciplineName(disciplineId);
              const status = draft.forced.player.includes(disciplineId) ? 'Your forced pick'
                : owner === 'player' ? 'Your pick'
                : draft.forced.opponent.includes(disciplineId) ? `Reserved for ${monster.name}`
                : owner === 'opponent' ? `${monster.name}’s pick`
                : draft.blocked.player.includes(disciplineId) ? 'Blocked by encounter'
                : enabled ? null : draft.activeSeat === 'player' ? 'Would leave no legal draft'
                : draft.activeSeat === null ? 'Draft complete' : `${monster.name}’s turn`;
              return (
                <div key={disciplineId} onMouseEnter={() => setHoveredDiscipline(disciplineId)}
                  onMouseLeave={() => setHoveredDiscipline(null)}>
                  <button type="button" disabled={!enabled}
                    className="discipline-draft__choice combat-metal-frame" data-owner={owner}
                    aria-label={status ? `${name} · ${status}` : name}
                    onFocus={(event) => {
                      if (event.currentTarget.matches(':focus-visible')) setFocusedDiscipline(disciplineId);
                    }}
                    onBlur={() => setFocusedDiscipline(null)}
                    onKeyDown={(event) => moveFocus(event, index)}
                    onClick={() => {
                      playClick();
                      advanceFocus.current = true;
                      onPick(disciplineId);
                    }}>
                    <span className="discipline-draft__art combat-slate-socket">
                      <DisciplineArtwork discipline={disciplineId} />
                    </span>
                    <span className="discipline-draft__name">{name}</span>
                    {status && !owner && <span className="discipline-draft__status">{status}</span>}
                  </button>
                </div>
              );
            })}
          </div>
          {draft.activeSeat === null && (
            <button ref={startRef} type="button" className="combat-button combat-button--primary discipline-draft__start"
              aria-disabled={locked || undefined} onClick={() => { if (!locked) { playClick(); onStart(); } }}>Start</button>
          )}
        </div>
        <div className="combat-sidebar combat-opponent">
          <CombatantPanel label="Opponent" name={monster.name} monster={monster}>
            <DraftPicks picks={draft.picked.opponent} quota={draft.rules.quotas.opponent} />
          </CombatantPanel>
        </div>
      </div>

      <p role="status" className="sr-only">
        Your picks: {draft.picked.player.map(disciplineName).join(', ') || 'None'}.
        {' '}{monster.name}’s picks: {draft.picked.opponent.map(disciplineName).join(', ') || 'None'}.
      </p>
      <footer className="combat-footer">
        <CombatHand label={preview ? `${disciplineName(preview.disciplineId)} runes` : 'Discipline preview'}
          cards={preview?.cards.map(({ id, definitionId }) => ({ id, card: cardDefinitions[definitionId] })) ?? []} />
      </footer>
    </main>
  );
}
