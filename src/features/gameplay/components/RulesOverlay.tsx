import { useEffect, useRef } from 'react';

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
            <p>Both sides start at full health and draft three Disciplines each. A pick locks that Discipline for the other side. Each pick adds five cards to your match deck.</p>
          </section>
          <section>
            <h3 className="text-sm text-[#f2c14e]">Take a Turn</h3>
            <p>Start with two cards. Draw one at the start of each turn and resolve start-of-turn Passives. Play as many cards as you like. Cards beyond the six-card hand limit go to discard. An empty deck reshuffles its discard pile when you next draw.</p>
          </section>
          <section>
            <h3 className="text-sm text-[#f2c14e]">Play Cards</h3>
            <p>Play a card on an open square on the shared board, or use Consume to replace an eligible rune and absorb its Power. Cast resolves on play. Choose mandatory targets when prompted. Destroy, Consume, and shield breaks send cards to discard and trigger Overload.</p>
          </section>
          <section>
            <h3 className="text-sm text-[#f2c14e]">End Your Turn</h3>
            <p>End-of-turn Passives resolve first. Your total board Power then attacks the enemy. Shields absorb damage from left to right, top to bottom, and a rune breaks when its Shield reaches zero. Excess damage hits health. The opening attack is skipped.</p>
          </section>
          <section>
            <h3 className="text-sm text-[#f2c14e]">Win and Upgrade</h3>
            <p>Reduce the enemy to zero health before the 40-round limit. After a win, you can swap one reward for a card of the same Discipline. Keep exploring Greenwood to find Golem Lord.</p>
          </section>
          <button ref={closeRef} type="button" onClick={onClose} className="pixel-button pixel-button--primary">Close Rules</button>
        </div>
      </section>
    </div>
  );
}
