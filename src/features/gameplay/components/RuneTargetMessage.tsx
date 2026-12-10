import type { ReactNode } from 'react';

export function RuneTargetMessage({ children, className }: { children: ReactNode; className: string }) {
  return (
    <div className={`pixel-message-panel text-xs tracking-[0.08em] text-[#fff8d8] ${className}`} role="status" aria-live="polite">
      {children}
    </div>
  );
}
