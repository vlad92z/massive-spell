import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SoloStartScreen } from './SoloStartScreen';
import * as soloPersistence from '../utils/soloPersistence';

function renderSoloRoute(path: string) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <SoloStartScreen />
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('Adventure combat preview entry', () => {
  it('keeps the normal Adventure launch and offers the preview in development', () => {
    vi.stubEnv('DEV', true);

    const html = renderSoloRoute('/solo');

    expect(html).toContain('New Game');
    expect(html).toContain('Combat Preview');
    expect(html).not.toContain('Shared board');
  });

  it('renders the fixed 4×4 fixture in place of the Adventure launch', () => {
    vi.stubEnv('DEV', true);
    const loadSave = vi.spyOn(soloPersistence, 'loadSoloState');

    const html = renderSoloRoute('/solo?combat-preview');

    expect(html).toContain('Shared board');
    expect(html.match(/<tr>/g)).toHaveLength(4);
    expect(html.match(/aria-label="Empty square"/g)).toHaveLength(16);
    expect(html).toContain('Cinder');
    expect(html).toContain('Back to Adventure');
    expect(html).not.toContain('New Game');
    expect(loadSave).not.toHaveBeenCalled();
  });

  it('loads the normal Adventure launch for the preview URL in production', () => {
    vi.stubEnv('DEV', false);

    const html = renderSoloRoute('/solo?combat-preview');

    expect(html).toContain('New Game');
    expect(html).not.toContain('Combat Preview');
    expect(html).not.toContain('Shared board');
  });
});
