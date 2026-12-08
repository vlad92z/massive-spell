import { useEffect, useRef } from 'react';
import { BASE_FOCUS, DEFAULT_MATCH_RULES } from '../../../utils/sharedCombat';

export function RulesOverlay({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeRef.current?.focus(); }, []);

  return (
    <div className="pixel-modal-backdrop fixed inset-0 z-100 flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-labelledby="combat-rules-title"
        className="pixel-modal max-h-full w-full max-w-3xl overflow-auto p-2 font-pixel"
        onClick={(event) => event.stopPropagation()} onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
          if (event.key === 'Tab') event.preventDefault();
        }}>
        <div className="pixel-modal__inner space-y-5 p-4 text-xs leading-6 text-[#fff8d8] sm:p-8">
          <h2 id="combat-rules-title" className="pixel-section-title text-3xl">How to Play</h2>
          <section>
            <h3 className="text-sm text-[#f2c14e]">Draft</h3>
            <p>Both sides start at full health and draft three Disciplines each. A pick locks that Discipline for the other side. Each pick adds five runes to your match deck.</p>
          </section>
          <section>
            <h3 className="text-sm text-[#f2c14e]">Take a Turn</h3>
            <p>Both sides start with five runes. The first player gets {DEFAULT_MATCH_RULES.firstTurnFocus} Focus on the opening turn. Both sides get {BASE_FOCUS} Focus on all later turns. After start-of-turn Passives, spend 1 Focus to draw or 2 Focus to play a rune. Keep unplayed runes between turns. If you draw with six runes in hand, the new rune goes to discard. An empty draw pile reshuffles its discard pile when you next draw.</p>
          </section>
          <section>
            <h3 className="text-sm text-[#f2c14e]">Play Runes</h3>
            <p>Play a rune on an open square on the shared board, or use Consume to replace an eligible rune and absorb its Power. You immediately gain any Shield shown on the rune. Cast resolves on play. Choose mandatory targets when prompted. Destroy and Consume send runes to discard and trigger Overload.</p>
          </section>
          <section>
            <h3 className="text-sm text-[#f2c14e]">End Your Turn</h3>
            <p>End-of-turn Passives resolve first. Your total board Power then attacks the enemy, starting on the opening turn. Damage spends the defender's Shield first and hits Health with any excess. Damage leaves runes on the board. After your attack, your own Focus resets to {BASE_FOCUS}.</p>
          </section>
          <section>
            <h3 className="text-sm text-[#f2c14e]">Win and Upgrade</h3>
            <p>Reduce the enemy to zero health before the 40-round limit. When an encounter offers a reward, you can swap it for a rune of the same Discipline. Keep exploring Greenwood to find Golem Lord.</p>
          </section>
          <button ref={closeRef} type="button" onClick={onClose} className="pixel-button pixel-button--primary">Close Rules</button>
        </div>
      </section>
    </div>
  );
}
