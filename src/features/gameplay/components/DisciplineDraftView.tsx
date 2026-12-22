import { useEffect, useLayoutEffect, useRef } from 'react';
import { useClickSound } from '../../../hooks/useClickSound';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import type { CombatCatalog } from '../../../types/sharedCombat';
import type { DisciplineDraft } from '../../../utils/disciplineDraft';
import type { MonsterDefinition } from '../../../utils/monsterCatalog';
import { getDraftOptions } from '../../../utils/disciplineDraft';
import { disciplineName } from '../../../utils/draftDescriptions';
import { SHARED_COMBAT_CATALOG, STARTER_CARD_MEDIA } from '../../../utils/sharedCombatCatalog';
import type { CombatRequestState } from '../hooks/useGameSession';
import { DEFAULT_MATCH_RULES } from '../../../utils/sharedCombatQueries';
import { CombatHand } from './CombatHand';
import { CombatantPanel } from './CombatantPanel';
import { RuneProjectile } from './RuneProjectile';
import { RUNE_FADE_MS, RUNE_TRAVEL_MS, type ProjectileDiscipline } from './combatBoardMotion';
import { createRoot } from 'react-dom/client';
import './SharedRuneCard.css';
import { CombatRequestNotice } from './CombatRequestNotice';
import './CombatScene.css';
import './SharedCombatView.css';
import './DisciplineDraftView.css';

const arrows: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 };
const descriptions: Record<string, string> = {
  fire: 'Consume and destroy runes. Deal lots of damage to yourself and others.',
  frost: 'Protect yourself. Increase your block.',
  wind: 'Increase your focus. Return runes.',
  void: 'Discard and destroy runes.',
  life: 'Heal and protect yourself.',
  lightning: 'Destroy your own runes to harm your opponent.',
};
const cardDefinitions: CombatCatalog['cards'] = SHARED_COMBAT_CATALOG.cards;
const cardMedia: Readonly<Record<string, { cardImageSrc: string }>> = STARTER_CARD_MEDIA;

function DisciplineArtwork({ discipline }: { discipline: string }) {
  const card = Object.values(cardDefinitions).find((entry) => entry.disciplineId === discipline && cardMedia[entry.id]);
  return card ? <img className="discipline-draft__image" src={cardMedia[card.id].cardImageSrc} alt="" />
    : null;
}

function DraftPicks({ picks, quota, seat }: { picks: readonly string[]; quota: number; seat: string }) {
  return (
    <ul className="discipline-draft__picks" aria-label={seat === 'player' ? 'Player draft slots' : 'Opponent draft slots'}>
      {Array.from({ length: quota }, (_, index) => {
        const pick = picks[index];
        const label = pick ? disciplineName(pick) : 'Empty draft slot';
        return (
          <li key={index} className="discipline-draft__slot combat-slate-socket" data-seat={seat} data-slot={index} title={pick ? label : undefined}>
            {pick && <DisciplineArtwork discipline={pick} />}
            <span className="sr-only">{label}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function DisciplineDraftView({ draft, monster, playerHealth, opponentHealth, onPick, onStart, actions, request }: {
  draft: DisciplineDraft;
  monster: MonsterDefinition;
  playerHealth: number;
  opponentHealth: number;
  onPick: (disciplineId: string) => void;
  onStart: () => void;
  actions: ReactNode;
  request?: CombatRequestState;
}) {
  const playClick = useClickSound();
  const previousPicks = useRef(draft.picked);
  const fieldRef = useRef<HTMLDivElement>(null);
  const choicesRef = useRef<HTMLUListElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const advanceFocus = useRef(true);
  const legal = getDraftOptions(draft, 'player');
  const locked = !!request && request.status !== 'idle';
  useLayoutEffect(() => {
    const previous = previousPicks.current;
    previousPicks.current = draft.picked;
    const cleanups: (() => void)[] = [];
    for (const seat of ['player', 'opponent'] as const) {
      draft.picked[seat].forEach((id, index) => {
        if (previous[seat].includes(id)) return;
        const source = choicesRef.current?.querySelector<HTMLElement>(`[data-choice="${id}"]`);
        const target = fieldRef.current?.querySelector<HTMLElement>(`.discipline-draft__slot[data-seat="${seat}"][data-slot="${index}"]`);
        if (!source || !target || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const from = source.getBoundingClientRect();
        const to = target.getBoundingClientRect();
        const element = document.createElement('div');
        element.className = 'combat-board__flying-artwork discipline-draft__projectile';
        element.dataset.projectile = id;
        document.body.appendChild(element);
        const root = createRoot(element);
        if (id !== 'lightning') root.render(<RuneProjectile discipline={id as ProjectileDiscipline} />);
        else element.classList.add('discipline-draft__projectile--lightning');
        const x1 = from.left + from.width / 2, y1 = from.top + from.height / 2;
        const x2 = to.left + to.width / 2, y2 = to.top + to.height / 2;
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const transform = (x: number, y: number, scale: number) => `translate3d(calc(${x}px - 50%), calc(${y}px - 50%), 0) rotate(${angle}rad) scale(${scale})`;
        const duration = RUNE_TRAVEL_MS + RUNE_FADE_MS;
        const animation = element.animate([
          { transform: transform(x1, y1, 0.62), opacity: 0.85 },
          { transform: transform(x2, y2, 1), opacity: 1, offset: RUNE_TRAVEL_MS / duration },
          { transform: transform(x2, y2, 1.45), opacity: 0 },
        ], { duration, fill: 'both' });
        let cleaned = false;
        const cleanup = () => { if (cleaned) return; cleaned = true; animation.cancel(); root.unmount(); element.remove(); };
        animation.onfinish = cleanup;
        cleanups.push(cleanup);
      });
    }
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [draft.picked]);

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
      if (!buttons[target].disabled) {
        buttons[target].focus();
        return;
      }
    }
  }

  return (
    <main className="combat-screen combat-screen--match discipline-draft" aria-label="Discipline Draft" style={{
      '--board-columns': DEFAULT_MATCH_RULES.columns, '--board-rows': DEFAULT_MATCH_RULES.rows,
    } as CSSProperties}>
      <header className="combat-toolbar">
        {actions}
        {draft.activeSeat === null && (
          <button ref={startRef} type="button" className="combat-button combat-button--primary"
            aria-disabled={locked || undefined} onClick={() => { if (!locked) { playClick(); onStart(); } }}>Start</button>
        )}
        <CombatRequestNotice request={request} />
      </header>

      <div ref={fieldRef} className="combat-field">
        <div className="combat-sidebar combat-player">
          <CombatantPanel label="Player" stats={{ health: playerHealth, power: 0, shield: 0 }} />
          <DraftPicks seat="player" picks={draft.picked.player} quota={draft.rules.quotas.player} />
        </div>
        <div className="discipline-draft__board-space" aria-hidden="true" />
        <div className="combat-sidebar combat-opponent">
          <CombatantPanel label="Opponent" monster={monster} stats={{ health: opponentHealth, power: 0, shield: 0 }} />
          <DraftPicks seat="opponent" picks={draft.picked.opponent} quota={draft.rules.quotas.opponent} />
        </div>
      </div>

      <p role="status" className="sr-only">
        Your picks: {draft.picked.player.map(disciplineName).join(', ') || 'None'}.
        {' '}{monster.name}’s picks: {draft.picked.opponent.map(disciplineName).join(', ') || 'None'}.
      </p>
      <footer>
        <CombatHand listRef={choicesRef} label="Disciplines"
          cards={draft.pools.player.map((id) => ({ id }))}
          renderCard={(disciplineId, index) => {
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
              <button type="button" disabled={!enabled}
                className="discipline-draft__choice shared-rune-card shared-rune-card--hand" data-discipline={disciplineId} data-choice={disciplineId} data-owner={owner}
                aria-label={`${name}. ${descriptions[disciplineId] ?? ""}${status ? ` ${status}` : ""}`}
                onKeyDown={(event) => moveFocus(event, index)}
                onClick={() => {
                  playClick();
                  advanceFocus.current = true;
                  onPick(disciplineId);
                }}>
                <span className="shared-rune-card__artwork">
                  <DisciplineArtwork discipline={disciplineId} />
                </span>
                <span className="shared-rune-card__box shared-rune-card__title font-pixel">{name}</span>
                <span className="shared-rune-card__box shared-rune-card__effects">{descriptions[disciplineId]?.split(/(?<=\.) /)[0]}</span>
                <span className="shared-rune-card__box shared-rune-card__effects shared-rune-card__effects--passive">{descriptions[disciplineId]?.split(/(?<=\.) /).slice(1).join(" ")}</span>
                {status && !owner && <span className="discipline-draft__status">{status}</span>}
              </button>
            );
          }} />
      </footer>
    </main>
  );
}
