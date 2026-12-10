import { Button } from '../../../components/layout';

export function EndTurnControl({ className, buttonClassName, disabled, onClick }: {
  className?: string;
  buttonClassName?: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <div className={className}>
      <Button
        type="button"
        variant="secondary"
        size="large"
        disabled={disabled}
        title={disabled ? 'End Turn is unavailable' : 'End turn'}
        onClick={onClick}
        className={buttonClassName ?? 'pixel-game-button min-w-37.5 rounded-none !border-4 !border-[#141313] !bg-[#efe7c3] px-5 py-4 text-xs !text-[#171518] tracking-[0.16em] hover:!bg-[#d9d2a6]'}
      >
        End Turn
      </Button>
    </div>
  );
}
