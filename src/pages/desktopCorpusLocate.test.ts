import { expect, it } from 'vitest';
import { readDesktopCorpusLocate, readDesktopWorkspaceTarget } from './desktopCorpusLocate';

it('keeps segment locating strict while accepting manuscript-only Dashboard targets', () => {
  const manuscript = new URLSearchParams({ manuscriptId: ' target ' });
  expect(readDesktopCorpusLocate(manuscript)).toBeNull();
  expect(readDesktopWorkspaceTarget(manuscript)).toEqual({ manuscriptId: 'target', layerId: '' });
  const segment = new URLSearchParams({ manuscriptId: 'm', layerId: 'l', unitId: 'u' });
  expect(readDesktopCorpusLocate(segment)).toEqual({
    manuscriptId: 'm',
    layerId: 'l',
    unitId: 'u',
  });
  expect(readDesktopWorkspaceTarget(new URLSearchParams('manuscriptId=%20'))).toBeNull();
});
