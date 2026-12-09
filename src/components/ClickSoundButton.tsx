/**
 * ClickSoundButton - plays the click sound before running its action.
 */
import { forwardRef, useId, type FocusEventHandler, type PointerEventHandler, type ReactElement } from 'react';
import { useClickSound } from '../hooks/useClickSound';

interface ClickSoundButtonProps {
  title: string;
  description?: string;
  className?: string;
  action: () => void;
  isActive?: boolean;
  onFocus?: FocusEventHandler<HTMLButtonElement>;
  onPointerDown?: PointerEventHandler<HTMLButtonElement>;
}

export const ClickSoundButton = forwardRef<HTMLButtonElement, ClickSoundButtonProps>(function ClickSoundButton(
  { title, description, className, action, isActive = false, onFocus, onPointerDown },
  ref,
): ReactElement {
  const playClickSound = useClickSound();
  const descriptionId = useId();

  const handleClick = () => {
    playClickSound();
    action();
  };

  return (
    <button
      ref={ref}
      type="button"
      className={className}
      aria-label={description ? title : undefined}
      aria-describedby={description ? descriptionId : undefined}
      data-active={isActive ? 'true' : undefined}
      onClick={handleClick}
      onFocus={onFocus}
      onPointerDown={onPointerDown}
    >
      {title}
      {description && <span id={descriptionId} className="click-sound-button__description">{description}</span>}
    </button>
  );
});
