import { useEffect, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { ClickSoundButton } from '../../../components/ClickSoundButton';

export function GameStartMenu({ title, onBack, onContinue, continueLabel, onNew, newLabel, aside }: {
  title: string;
  onBack: () => void;
  onContinue?: () => void;
  continueLabel: string;
  onNew: () => void;
  newLabel: string;
  aside?: ReactNode;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const canContinue = !!onContinue;

  useEffect(() => {
    menuRef.current?.querySelector<HTMLButtonElement>('[data-entry] button')?.focus();
  }, [canContinue]);

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      onBack();
      return;
    }
    const offset = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!offset) return;
    const buttons = Array.from(menuRef.current?.querySelectorAll('button') ?? []);
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    event.preventDefault();
    buttons[(index + offset + buttons.length) % buttons.length]?.focus();
  }

  return (
    <main className="pixel-screen relative flex min-h-screen items-center justify-center overflow-hidden px-6 py-10">
      <div ref={menuRef} onKeyDown={moveFocus} className="relative w-full max-w-140">
        <div className="flex items-center justify-between gap-4">
          <ClickSoundButton title="← Back" action={onBack}
            className="pixel-button pixel-button--utility pixel-button--compact w-auto" />
          {aside}
        </div>
        <section className="pixel-panel mt-5 p-2">
          <div className="pixel-panel-inset px-6 py-7 text-center md:px-10 md:py-9">
            <h1 className="font-pixel text-4xl uppercase leading-none text-[#fff8d8] md:text-5xl">{title}</h1>
          </div>
        </section>
        <div className="mt-5 flex flex-col gap-4">
          {onContinue && <div data-entry><ClickSoundButton title={continueLabel} action={onContinue} className="pixel-button pixel-button--utility" /></div>}
          <div data-entry><ClickSoundButton title={newLabel} action={onNew} className="pixel-button pixel-button--primary" /></div>
        </div>
      </div>
    </main>
  );
}
