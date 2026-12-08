import { beforeEach, expect, it, vi } from 'vitest';
beforeEach(() => vi.resetModules());
it('keeps both visited locators across active-session changes and updates titles without merging copies', async () => {
  const state = await import('./openProjectSession');
  const original = {
    projectId: 'same-id',
    absolutePath: '/field/original',
    displayTitle: { und: 'Field notes' },
    lastOpenedAt: '2026-12-05T00:00:00Z',
  };
  state.trackOpenedProjectSession(original);
  state.rememberOpenProjectSession('a');
  state.trackOpenedProjectSession({
    ...original,
    absolutePath: '/downloads/copy',
    restoredFrom: original.absolutePath,
  });
  state.rememberOpenProjectSession('b');
  expect(state.readOpenedProjects().map((p) => p.absolutePath)).toEqual([
    '/field/original',
    '/downloads/copy',
  ]);
  state.trackOpenedProjectSession({
    ...original,
    absolutePath: '/downloads/copy',
    displayTitle: { und: 'Renamed copy' },
  });
  expect(state.readOpenedProjects()[1]).toMatchObject({
    displayTitle: { und: 'Renamed copy' },
    restoredFrom: '/field/original',
  });
  expect(state.readOpenProjectSession()).toBe('b');
  state.retargetOpenedProject('/field/original', '/field/moved');
  expect(state.readOpenedProjects().map((p) => p.absolutePath)).toEqual([
    '/field/moved',
    '/downloads/copy',
  ]);
  state.retargetOpenedProject('/downloads/copy', '/field/moved');
  expect(state.readOpenedProjects().map((p) => p.absolutePath)).toEqual(['/field/moved']);
});
