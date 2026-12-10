import { useEffect, useRef } from 'react';
import type { CombatRequestState } from '../hooks/useGameSession';

export function CombatRequestNotice({ request }: { request?: CombatRequestState }) {
  const retryButton = useRef<HTMLButtonElement>(null);
  const status = request?.status ?? 'idle';
  useEffect(() => {
    if (status === 'failed') retryButton.current?.focus();
  }, [status]);

  if (status === 'idle') return null;
  if (status === 'pending') return <p role="status" className="pixel-message-panel px-2 py-1 text-xs">Resolving combat…</p>;

  return (
    <div className="pixel-message-panel flex items-center gap-2 px-2 py-1 text-xs">
      <p role="alert">The combat action failed.</p>
      <button ref={retryButton} type="button" className="woodland-button" onClick={request?.retry}>Retry</button>
    </div>
  );
}
