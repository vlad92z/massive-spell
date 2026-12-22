import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useClickSound } from '../../../hooks/useClickSound';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import type { CombatCatalog, MatchSeat } from '../../../types/sharedCombat';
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

const draftTravelMs = 2 * RUNE_TRAVEL_MS;
const draftProjectileMs = draftTravelMs + 2 * RUNE_FADE_MS;

interface PickOrigins {
  seat: MatchSeat;
  index: number;
  cards: ReadonlyMap<string, DOMRect>;
}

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

export function DisciplineDraftView({ draft, monster, playerHealth, opponentHealth, onPick, onOpponentPick, opponentDelay, onStart, actions, request }: {
  draft: DisciplineDraft;
  monster: MonsterDefinition;
  playerHealth: number;
  opponentHealth: number;
  onPick: (disciplineId: string) => void;
  onOpponentPick: () => void;
  opponentDelay: number;
  onStart: () => void;
  actions: ReactNode;
  request?: CombatRequestState;
}) {
  const playClick = useClickSound();
  const [origins, setOrigins] = useState<PickOrigins | null>(null);
  const projectileRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const choicesRef = useRef<HTMLUListElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const advanceFocus = useRef(true);
  const legal = getDraftOptions(draft, 'player');
  const locked = !!request && request.status !== 'idle';
  const choices = draft.pools.player.filter((id) => !draft.picked.player.includes(id) && !draft.picked.opponent.includes(id));
  const flyingId = origins && draft.picked[origins.seat][origins.index];
  const origin = flyingId ? origins?.cards.get(flyingId) : undefined;
  const animating = !!origin;

  const capturePickOrigins = useCallback((seat: MatchSeat) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cards = new Map<string, DOMRect>();
    choicesRef.current?.querySelectorAll<HTMLButtonElement>('button[data-choice]').forEach((card) => {
      const id = card.dataset.choice;
      if (id) cards.set(id, card.getBoundingClientRect());
    });
    setOrigins({ seat, index: draft.picked[seat].length, cards });
  }, [draft.picked]);

  useEffect(() => {
    if (draft.activeSeat !== 'opponent' || locked || animating) return;
    const timer = window.setTimeout(() => {
      capturePickOrigins('opponent');
      advanceFocus.current = true;
      onOpponentPick();
    }, opponentDelay);
    return () => window.clearTimeout(timer);
  }, [draft.activeSeat, locked, animating, opponentDelay, capturePickOrigins, onOpponentPick]);

  useLayoutEffect(() => {
    const projectile = projectileRef.current;
    if (!projectile || !origins || !origin) return;
    const slot = fieldRef.current?.querySelector<HTMLElement>(
      `.discipline-draft__slot[data-seat="${origins.seat}"][data-slot="${origins.index}"]`,
    );
    const target = slot?.getBoundingClientRect();
    if (!target || !projectile.animate) return;

    const x1 = origin.left + origin.width / 2;
    const y1 = origin.top + origin.height / 2;
    const x2 = target.left + target.width / 2;
    const y2 = target.top + target.height / 2;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const transform = (x: number, y: number, scale: number) =>
      `translate3d(calc(${x}px - 50%), calc(${y}px - 50%), 0) rotate(${angle}rad) scale(${scale})`;
    const animation = projectile.animate([
      { transform: transform(x1, y1, 0.62), opacity: 0.85 },
      { transform: transform(x2, y2, 1), opacity: 1, offset: draftTravelMs / draftProjectileMs },
      { transform: transform(x2, y2, 1.45), opacity: 0 },
    ], { duration: draftProjectileMs, fill: 'both' });
    return () => animation.cancel();
  }, [origins, origin]);

  useEffect(() => {
    if (!animating) return;
    const timer = window.setTimeout(() => setOrigins(null), draftProjectileMs);
    return () => window.clearTimeout(timer);
  }, [animating, origins]);

  useEffect(() => {
    if (!advanceFocus.current || animating || draft.activeSeat === 'opponent') return;
    advanceFocus.current = false;
    if (draft.activeSeat === null) startRef.current?.focus();
    else choicesRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [draft, animating]);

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
            aria-disabled={locked || animating || undefined} onClick={() => { if (!locked && !animating) { playClick(); onStart(); } }}>Start</button>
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
          cards={choices.map((id) => ({ id }))}
          renderCard={(disciplineId, index) => {
            const enabled = !animating && legal.includes(disciplineId);
            const name = disciplineName(disciplineId);
            const status = draft.blocked.player.includes(disciplineId) ? 'Blocked by encounter'
              : draft.activeSeat === 'opponent' ? `${monster.name}’s turn`
              : legal.includes(disciplineId) ? null : 'Would leave no legal draft';
            return (
              <button type="button" disabled={!enabled}
                className="discipline-draft__choice shared-rune-card shared-rune-card--hand" data-discipline={disciplineId} data-choice={disciplineId}
                aria-label={`${name}. ${descriptions[disciplineId] ?? ""}${status ? ` ${status}` : ""}`}
                onKeyDown={(event) => moveFocus(event, index)}
                onClick={() => {
                  playClick();
                  capturePickOrigins('player');
                  advanceFocus.current = true;
                  onPick(disciplineId);
                }}>
                <span className="shared-rune-card__artwork">
                  <DisciplineArtwork discipline={disciplineId} />
                </span>
                <span className="shared-rune-card__box shared-rune-card__title font-pixel">{name}</span>
                <span className="shared-rune-card__box shared-rune-card__effects">{descriptions[disciplineId]?.split(/(?<=\.) /)[0]}</span>
                <span className="shared-rune-card__box shared-rune-card__effects shared-rune-card__effects--passive">{descriptions[disciplineId]?.split(/(?<=\.) /).slice(1).join(" ")}</span>
                {status && <span className="discipline-draft__status">{status}</span>}
              </button>
            );
          }} />
      </footer>
      {flyingId && animating && (
        <div ref={projectileRef} data-projectile={flyingId} aria-hidden="true"
          className={`combat-board__flying-artwork discipline-draft__projectile${flyingId === 'lightning' ? ' discipline-draft__projectile--lightning' : ''}`}>
          {flyingId !== 'lightning' && <RuneProjectile discipline={flyingId as ProjectileDiscipline} travelMs={draftTravelMs} durationMs={draftProjectileMs} />}
        </div>
      )}
    </main>
  );
}
