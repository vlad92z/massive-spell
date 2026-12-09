import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { createQuickPlayMatch, createQuickPlaySession } from '../utils/quickPlay';
import { saveQuickPlayState } from '../utils/quickPlayPersistence';
import { QuickPlayScreen } from './QuickPlayScreen';

afterEach(() => vi.unstubAllGlobals());

it('opens on the Quick Play menu and shows Continue only with a valid save', () => {
  const values = new Map<string, string>();
  vi.stubGlobal('window', { localStorage: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  } });
  const render = () => renderToStaticMarkup(<MemoryRouter><QuickPlayScreen /></MemoryRouter>);
  expect(render()).toContain('>New Game</button>');
  expect(render()).not.toContain('aria-label="Continue"');

  saveQuickPlayState(createQuickPlaySession(42));
  const savedDraft = render();
  expect(savedDraft).toContain('aria-label="Continue"');
  expect(savedDraft).toContain('Draft in progress');
  expect(savedDraft).not.toContain('aria-label="Discipline Draft"');

  const match = createQuickPlayMatch(['fire', 'frost', 'wind'], 'player', () => 0.5);
  saveQuickPlayState({ seed: 42, randomState: 42, draft: null, match });
  expect(render()).toContain('Match in progress');

  for (const key of values.keys()) values.set(key, '{"version":1,"state":{}}');
  expect(render()).not.toContain('aria-label="Continue"');
  expect(render()).toContain('>New Game</button>');
});
