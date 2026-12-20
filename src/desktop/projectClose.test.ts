import { expect, it, vi } from 'vitest';
import { createProjectCloseFlow, type CloseDraft, type ProjectClosePhase } from './projectClose';
import type { DesktopReadHost } from './projectReadHost';
function scenario() {
  const inspect = vi
    .fn<NonNullable<DesktopReadHost['inspectProjectClose']>>()
    .mockResolvedValue({ state: 'ready', hasHistory: false });
  const release = vi
    .fn<NonNullable<DesktopReadHost['closeProjectSession']>>()
    .mockResolvedValue({ state: 'closed' });
  const current = {
    session: 'a',
    current: true,
    busy: false,
    pendingAction: false,
    drafts: [] as CloseDraft[],
  };
  const phases: ProjectClosePhase[] = [];
  const show = vi.fn((phase: ProjectClosePhase, _areas: string[], _saved: string[]) => {
    phases.push(phase);
  });
  const env = {
    host: { inspectProjectClose: inspect, closeProjectSession: release },
    show,
    read: () => current,
    closed: vi.fn(),
    dismiss: vi.fn(),
    removeRow: vi.fn(),
    refresh: vi.fn().mockResolvedValue(true),
    home: vi.fn(),
    pause: vi.fn(),
    afterSave: vi.fn().mockResolvedValue(undefined),
  };
  const act = createProjectCloseFlow(env);
  const draft = (area: string) => {
    const save = vi.fn<CloseDraft['save']>().mockImplementation(async () => {
      current.drafts = current.drafts.filter((i) => i.area !== area);
      return 'saved';
    });
    const item = { area, save, version: {}, unknown: false };
    current.drafts.push(item);
    return item;
  };
  return { env, current, show, act, inspect, release, draft, last: () => phases.at(-1) };
}

it('removes only an inactive locator without checking or touching the active session', async () => {
  const s = scenario();
  s.current.current = false;
  const d = s.draft('editor');
  await s.act();
  expect(s.env.removeRow).toHaveBeenCalledOnce();
  expect(s.inspect).not.toHaveBeenCalled();
  expect(d.save).not.toHaveBeenCalled();
  expect(s.env.pause).not.toHaveBeenCalled();
  expect(s.env.closed).not.toHaveBeenCalled();
});
it('checks for a new task or session before touching a draft', async () => {
  for (const changed of [false, true]) {
    const s = scenario();
    const d = s.draft('info');
    await s.act();
    s.inspect.mockImplementationOnce(async () => {
      if (changed) s.current.session = 'b';
      return { state: changed ? 'ready' : 'busy', hasHistory: true };
    });
    await s.act('save');
    expect(s.last()).toBe(changed ? 'changed' : 'busy');
    expect(d.save).not.toHaveBeenCalled();
    expect(s.release).not.toHaveBeenCalled();
  }
});
it('never submits pending secondary actions and asks again when an approved draft changes', async () => {
  const s = scenario();
  const d = s.draft('directory');
  await s.act();
  d.version = {};
  await s.act('discard');
  expect(s.last()).toBe('drafts');
  s.current.pendingAction = true;
  await s.act('save');
  expect(s.last()).toBe('pendingAction');
  expect(d.save).not.toHaveBeenCalled();
  expect(s.release).not.toHaveBeenCalled();
});
it('does not reuse approval for a second draft changed while the first one saved', async () => {
  const s = scenario();
  s.draft('A');
  const b = s.draft('B');
  await s.act();
  s.env.afterSave.mockImplementationOnce(async () => {
    b.version = {};
  });
  await s.act('save');
  expect(s.last()).toBe('drafts');
  expect(b.save).not.toHaveBeenCalled();
  expect(s.release).not.toHaveBeenCalled();
});
it('checks a previous unknown save without granting permission to end history', async () => {
  const s = scenario();
  s.inspect.mockResolvedValue({ state: 'ready', hasHistory: true });
  s.draft('old').unknown = true;
  await s.act();
  expect(s.last()).toBe('saveUnknown');
  await s.act('verifySave');
  expect(s.last()).toBe('history');
  expect(s.release).not.toHaveBeenCalled();
  await s.act('cancel');
  expect(s.env.dismiss).toHaveBeenCalledOnce();
});
it('retains the remaining draft, names the saved area and retries only what is left', async () => {
  const s = scenario();
  const a = s.draft('A'),
    b = s.draft('B');
  b.save.mockResolvedValueOnce('saveFailed');
  await s.act();
  await s.act('save');
  expect(s.show).toHaveBeenLastCalledWith('saveFailed', ['B'], ['A']);
  expect(s.release).not.toHaveBeenCalled();
  await s.act('retrySave');
  expect(a.save).toHaveBeenCalledOnce();
  expect(b.save).toHaveBeenCalledTimes(2);
  expect(s.release).toHaveBeenCalledWith('a', true);
  expect(s.env.closed).toHaveBeenCalledOnce();
});
it('never resets the draft before release or submits it on a close retry', async () => {
  const s = scenario();
  const draft = s.draft('A');
  s.release.mockResolvedValueOnce({ state: 'failed' });
  await s.act();
  await s.act('discard');
  expect(s.last()).toBe('closeFailed');
  expect(s.current.drafts).toEqual([draft]);
  await s.act('retryClose');
  expect(draft.save).not.toHaveBeenCalled();
  expect(s.env.home).toHaveBeenCalledOnce();
});
it('serializes duplicate actions, recovers partial release, verifies a lost reply and retries only list refresh', async () => {
  const s = scenario();
  s.release.mockResolvedValueOnce({ state: 'partial' }).mockRejectedValueOnce(Error('lost'));
  await s.act();
  expect(s.last()).toBe('releaseFailed');
  s.inspect.mockResolvedValueOnce({ state: 'partial', hasHistory: false });
  await Promise.all([s.act('retryRelease'), s.act('retryRelease')]);
  expect(s.last()).toBe('closeUnknown');
  s.inspect.mockResolvedValueOnce({ state: 'closed', hasHistory: false });
  s.env.refresh.mockResolvedValueOnce(false);
  await s.act('verifyClose');
  expect(s.last()).toBe('refreshFailed');
  await s.act('refresh');
  expect(s.env.home).toHaveBeenCalledOnce();
  expect(s.release).toHaveBeenCalledTimes(2);
  expect(s.env.closed).toHaveBeenCalledOnce();
});
