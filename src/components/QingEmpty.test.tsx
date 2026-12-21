// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { QingEmpty, QingEmptyContext } from './QingEmpty';

beforeAll(async () => {
  await preloadLocaleDictionary('en-US');
});
afterEach(cleanup);

it('mounts the full set of decorative artwork only while Qing is active', () => {
  const scenes = [
    'welcome',
    'project',
    'assets',
    'search',
    'trash',
    'backup',
    'missing',
    'transcript',
    'recording',
    'layers',
    'segments',
    'dictionary',
    'orthography',
    'bridge',
    'people',
    'closed',
  ] as const;
  const view = (active: boolean) => (
    <LocaleProvider locale="en-US">
      <QingEmptyContext.Provider value={active}>
        {scenes.map((scene) => (
          <QingEmpty key={scene} scene={scene} copy />
        ))}
      </QingEmptyContext.Provider>
    </LocaleProvider>
  );
  const { container, rerender, queryByRole } = render(view(false));
  expect(container.querySelector('img')).toBeNull();
  const inkText = container.textContent;
  expect(inkText).toContain('Open a project first');
  rerender(view(true));
  expect(queryByRole('img')).toBeNull();
  const images = Array.from(container.querySelectorAll('img'));
  expect(images).toHaveLength(scenes.length);
  expect(new Set(images.map((image) => image.src)).size).toBe(scenes.length);
  for (const image of images) {
    expect(image.getAttribute('src')).toBeTruthy();
    expect(image.getAttribute('alt')).toBe('');
  }
  expect(container.textContent).toBe(inkText);
  expect(container.textContent).not.toContain('app.qingEmpty');
  rerender(view(false));
  expect(container.querySelector('img')).toBeNull();
  expect(container.textContent).toBe(inkText);
});
