import { useEffect, useState, type ReactNode } from 'react';
import { computeBoardScale, SCALING_CONFIG } from '../../../utils/boardScaling';

export function AdventureShell({ children, overlays }: { children: ReactNode; overlays?: ReactNode }) {
  const [boardScale, setBoardScale] = useState(() => {
    if (typeof window === 'undefined') return 1;
    return computeBoardScale(window.innerWidth, window.innerHeight);
  });

  useEffect(() => {
    const handleResize = () => setBoardScale(computeBoardScale(window.innerWidth, window.innerHeight));
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <div className="pixel-screen relative box-border flex min-h-screen w-full items-center justify-center">
      <div className="relative" style={{
        width: SCALING_CONFIG.baseWidth * boardScale,
        height: SCALING_CONFIG.baseHeight * boardScale,
      }}>
        <div
          className="pixel-game-shell absolute left-0 top-0 flex origin-top-left flex-col overflow-hidden"
          style={{
            width: SCALING_CONFIG.baseWidth,
            height: SCALING_CONFIG.baseHeight,
            transform: `scale(${boardScale})`,
          }}
          onClick={(event) => event.stopPropagation()}
        >
          {children}
        </div>
      </div>
      {overlays}
    </div>
  );
}
