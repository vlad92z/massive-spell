import type { ReactNode } from 'react';
import './DisciplineRuneArt.css';

const disciplinesWithArt = new Set(['fire', 'frost', 'wind', 'void', 'lightning', 'life']);

export function DisciplineRuneArt({ discipline, label, animated = false, fallback }: {
  discipline: string;
  label?: string;
  animated?: boolean;
  fallback?: () => ReactNode;
}) {
  if (!disciplinesWithArt.has(discipline)) return fallback?.() ?? null;

  const fire = discipline === 'fire';
  const artClass = fire ? 'board-fire' : `board-element board-element--${discipline}`;

  return (
    <span className={`discipline-rune-art ${artClass}`} data-static={!animated || undefined}
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label || undefined}>
      {fire ? (
        <>
          <svg className="board-fire__flames" viewBox="0 0 100 100" preserveAspectRatio={animated ? 'none' : undefined} aria-hidden="true">
            <path className="board-fire__outer" d="M50 90 C27 91 12 78 13 59 C14 48 20 41 20 31 C25 35 27 40 28 44 C27 31 36 24 37 12 C44 20 45 28 45 34 C51 26 55 17 55 7 C66 19 67 29 65 38 C72 32 74 26 74 21 C85 32 82 43 86 49 C94 68 82 90 50 90Z" />
            <path className="board-fire__middle" d="M50 87 C31 88 21 77 22 62 C23 52 31 48 31 37 C39 45 37 51 40 56 C44 48 47 41 47 29 C57 38 57 46 56 52 C63 47 65 40 65 35 C75 45 73 52 77 58 C83 73 72 87 50 87Z" />
            <path className="board-fire__inner" d="M50 83 C37 84 30 77 31 67 C32 60 37 57 39 51 C42 58 41 63 45 65 C48 59 50 54 51 47 C58 54 57 61 61 65 C64 62 66 57 66 54 C73 64 73 69 72 73 C70 80 61 83 50 83Z" />
          </svg>
          {animated && <>
            <span className="board-fire__ember board-fire__ember--one" />
            <span className="board-fire__ember board-fire__ember--two" />
            <span className="board-fire__ember board-fire__ember--three" />
          </>}
        </>
      ) : (
        <svg viewBox="0 0 100 100" aria-hidden="true" className="board-element__art">
          {discipline === 'frost' && <g className="board-element__pulse board-element__frost">
            <path d="M50 9 L72 34 L64 76 L50 91 L35 76 L28 34Z" fill="#8ce7ff" stroke="#d6faff" strokeWidth="2" />
            <path d="M50 9 L50 90 L35 76 L28 34Z" fill="#4ba9d0" /><path d="M50 9 L72 34 L50 46 L28 34Z" fill="#c4f6ff" /><path d="M50 46 L64 76 L50 90Z" fill="#65c9e9" />
            <path d="M22 19v12 M16 25h12 M78 61v10 M73 66h10" fill="none" stroke="#e0fcff" strokeWidth="2" />
          </g>}
          {discipline === 'wind' && <g className="board-element__spin board-element__wind" fill="none" strokeLinecap="round">
            <path d="M50 12 C72 12 88 26 88 45 C88 61 74 68 62 66 C52 64 50 55 55 50 C60 45 67 48 67 53" stroke="#f1f3f2" strokeWidth="5" />
            <path d="M49 88 C27 88 12 74 12 55 C12 39 26 32 38 34 C48 36 50 45 45 50 C40 55 33 52 33 47" stroke="#adb8ba" strokeWidth="5" />
            <path d="M24 25 C35 16 45 19 50 23 M76 75 C65 84 55 81 50 77" stroke="#ffffff" strokeWidth="2" />
          </g>}
          {discipline === 'void' && <g>
            <circle className="board-element__eclipse-halo" cx="50" cy="50" r="31" fill="none" stroke="#9451c3" strokeWidth="10" strokeDasharray="36 9 18 7" />
            <circle cx="50" cy="50" r="27" fill="#10091c" stroke="#c290e8" strokeWidth="2" />
            <path className="board-element__eclipse-wisp" d="M16 55 C18 25 43 11 66 19 M84 45 C82 75 57 89 34 81" fill="none" stroke="#be89e5" strokeWidth="4" strokeLinecap="round" opacity=".65" />
          </g>}
          {discipline === 'lightning' && <g>
            <circle className="board-element__pulse board-element__electric-orb" cx="50" cy="50" r="25" fill="#ffcf40" />
            <g className="board-element__bolts" fill="none" stroke="#fff8bd" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M49 22 L43 39 L53 38 L45 58 L59 47 L55 65 L68 50" /><path d="M31 31 L22 24 L26 39 L15 43 M72 32 L82 23 L78 39 L88 44 M31 69 L22 78 L36 75 L40 88 M69 69 L80 77 L67 76 L61 87" />
            </g>
          </g>}
          {discipline === 'life' && <g className="board-element__life board-element__pulse">
            <path d="M26 73 C17 43 37 19 78 16 C80 51 65 78 35 76Z" fill="#5ec75a" stroke="#bdf9a2" strokeWidth="2" />
            <path d="M19 84 C35 66 48 48 72 25 M43 59 L34 43 M52 49 L67 47 M59 40 L52 28" fill="none" stroke="#dbffb7" strokeWidth="3" strokeLinecap="round" />
            <circle cx="20" cy="33" r="2" fill="#d8ffbc" /><circle cx="80" cy="69" r="2" fill="#d8ffbc" />
          </g>}
        </svg>
      )}
    </span>
  );
}
