import { useEffect, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { ClickSoundButton } from '../../../components/ClickSoundButton';

export function GameStartMenu({ title, onBack, onContinue, continueLabel, continueDescription, onNew, newLabel, aside, titleGlow = false }: {
  title: string;
  onBack: () => void;
  onContinue?: () => void;
  continueLabel: string;
  continueDescription?: string;
  onNew: () => void;
  newLabel: string;
  aside?: ReactNode;
  titleGlow?: boolean;
}) {
  const menuRef = useRef<HTMLElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const canContinue = !!onContinue;

  useEffect(() => {
    primaryRef.current?.focus();
  }, [canContinue]);

  function moveFocus(event: KeyboardEvent<HTMLElement>) {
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
    <main ref={menuRef} onKeyDown={moveFocus} className="woodland-screen woodland-menu">
      <header className="woodland-menu__toolbar">
        <ClickSoundButton title="Back" action={onBack} className="woodland-button" />
        {aside}
      </header>
      <div className="woodland-menu__body">
        <h1 className={`woodland-menu__title woodland-heading${titleGlow ? ' woodland-menu__title--glow' : ''}`}>{title}</h1>
        <div className="woodland-menu__actions">
          {onContinue && <ClickSoundButton ref={primaryRef} title={continueLabel} description={continueDescription}
            action={onContinue} className="woodland-button woodland-button--primary" />}
          <ClickSoundButton ref={canContinue ? undefined : primaryRef} title={newLabel} action={onNew}
            className={canContinue ? 'woodland-button' : 'woodland-button woodland-button--primary'} />
        </div>
      </div>
    </main>
  );
}
