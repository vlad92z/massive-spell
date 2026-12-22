import { useEffect, useRef } from 'react';
import { BASE_FOCUS, DEFAULT_MATCH_RULES, LINES_TO_WIN, PLAY_FOCUS_COST } from '../../../utils/sharedCombatQueries';

export function RulesOverlay({ onClose, legacy = false }: { onClose: () => void; legacy?: boolean }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeRef.current?.focus(); }, []);

  return (
    <div className="woodland-dialog-backdrop"
      onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-labelledby="combat-rules-title"
        className="woodland-panel woodland-dialog w-full max-w-3xl overflow-auto"
        onClick={(event) => event.stopPropagation()} onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
          if (event.key === 'Tab') event.preventDefault();
        }}>
        <div className="space-y-5 p-4 text-sm leading-6 sm:p-8">
          <header className="flex items-center justify-between gap-4 border-b border-(--woodland-line) pb-4">
            <h2 id="combat-rules-title" className="woodland-heading text-3xl">How to Play</h2>
            <button ref={closeRef} type="button" onClick={onClose} className="woodland-button">Close Rules</button>
          </header>
          {legacy ? <>
          <section>
            <h3 className="text-lg">Draft</h3>
            <p>Both sides start at full health and draft three Disciplines each. A pick locks that Discipline for the other side. Each pick adds five runes to your match deck.</p>
          </section>
          <section>
            <h3 className="text-lg">Take a Turn</h3>
            <p>Both sides start with five runes. The first player gets {DEFAULT_MATCH_RULES.firstTurnFocus} Focus on the opening turn. Both sides get {BASE_FOCUS} Focus on all later turns. After start-of-turn Passives, spend 1 Focus to draw or {PLAY_FOCUS_COST} Focus to play a rune. Keep unplayed runes between turns. If you draw with six runes in hand, the new rune goes to discard. An empty draw pile reshuffles its discard pile when you next draw.</p>
          </section>
          <section>
            <h3 className="text-lg">Play Runes</h3>
            <p>Play a rune on an open square on the shared board, or use Consume to replace an eligible rune and absorb its Power and Shield. Your total Shield is the sum of Shield on your runes. Cast resolves on play. Choose mandatory targets when prompted. Destroy and Consume send runes to discard and trigger Overload.</p>
          </section>
          <section>
            <h3 className="text-lg">End Your Turn</h3>
            <p>End-of-turn Passives resolve first. Your total board Power then attacks the enemy, starting on the opening turn. The defender's total Shield blocks that much attack damage each turn. Any excess hits Health. Shield stays on the runes, and self-damage hits Health directly. After your attack, your own Focus resets to {BASE_FOCUS}.</p>
          </section>
          <section>
            <h3 className="text-lg">Win and Upgrade</h3>
            <p>Reduce the enemy to zero health before the 40-round limit. When an encounter offers a reward, you can swap it for a rune of the same Discipline. Keep exploring Greenwood to find Golem Lord.</p>
          </section>
          </> : <>
            <section>
              <h3 className="text-lg">Draft and Play</h3>
              <p>Draft three Disciplines. Each adds five runes to your deck and is exclusive to your side. Both sides draw three runes at the start of the match. Draw one at the start of each turn, then play one rune.</p>
            </section>
            <section>
              <h3 className="text-lg">Control Lines</h3>
              <p>Control a row or column by having more Power there. Tied lines give neither side a point. The first side to control {LINES_TO_WIN} lines after a turn and its effects resolve wins.</p>
            </section>
            <section>
              <h3 className="text-lg">Resolve Rune Effects</h3>
              <p>Play on an empty square or use Consume to replace an eligible rune and absorb its Power. Resolve any required targets before the turn advances. Some runes draw extra cards. With six runes in hand, additional draws go to discard.</p>
            </section>
            <section>
              <h3 className="text-lg">Passes and Ties</h3>
              <p>If you have no legal play, you pass. If both sides pass in succession without either changing the board, the higher score wins. The higher score also wins at the {DEFAULT_MATCH_RULES.roundLimit}-round limit. Equal scores end in a draw.</p>
            </section>
          </>}
        </div>
      </section>
    </div>
  );
}
