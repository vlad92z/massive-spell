import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { createQuickPlaySession } from '../utils/quickPlay';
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
  expect(render()).not.toContain('>Continue</button>');

  saveQuickPlayState(createQuickPlaySession(42));
  expect(render()).toContain('>Continue</button>');
  expect(render()).not.toContain('aria-label="Discipline Draft"');

  for (const key of values.keys()) values.set(key, '{"version":1,"state":{}}');
  expect(render()).not.toContain('>Continue</button>');
  expect(render()).toContain('>New Game</button>');
});
