import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { ProjectCreationHost, type ProjectCreationWorker } from './projectCreationHost';
import { ProjectCreationHistoryHost } from './projectCreationHistoryHost';
import { executeProjectCreation } from './skeleton/projectCreationCommands';
import { CreationFiles } from './skeleton/projectCreationFiles';
import { CreationHistory } from './skeleton/projectCreationHistory';
import { resetDesktopSessions, liveDesktopSession } from '../db/desktop/projectSession';
import type { ProjectCreationHistoryView } from './projectCreationTypes';
vi.mock('../db/desktop/schema', async (original) => ({
  ...(await original<typeof import('../db/desktop/schema')>()),
  DESKTOP_PROJECT_USER_VERSION: 37,
  DESKTOP_PROJECT_SCHEMA_SQL: (
    await import('../../scripts/lib/desktop-1d1-format-proposal.mjs')
  ).loadDesktop1d1FormatProposal().sql,
}));
const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});
function fixture() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'jieyu-recovery-host-')));
  roots.push(root);
  const profile = path.join(root, 'profile'),
    parent = path.join(root, 'projects'),
    other = path.join(root, 'other');
  for (const folder of [profile, parent, other]) fs.mkdirSync(folder);
  let picked: string | null = parent;
  const worker: ProjectCreationWorker = async (action, input, authority) =>
    executeProjectCreation(profile, {
      action,
      input,
      ...(authority === undefined ? {} : { authority }),
    });
  const fresh = () => {
    const creator = new ProjectCreationHost(
      profile,
      async () => picked,
      worker,
      () => {},
      async (opened) => opened,
    );
    return { creator, history: new ProjectCreationHistoryHost(worker, creator) };
  };
  const native = fresh();
  const create = async () => {
    const grant = await native.creator.choose(1, null);
    if (grant.status !== 'granted') throw new Error('missing grant');
    const result = await native.creator.submit(1, grant.grantId, {
      title: { und: 'Fieldwork' },
      objectLanguages: [{ languageId: 'lang' }],
      workingLanguages: [{ languageId: 'lang' }],
      newLanguages: [
        {
          draftId: 'lang',
          definition: { name: { und: 'Without ISO' }, sourceType: 'user-custom' },
        },
      ],
      fieldValues: {},
    });
    expect(result.state).toBe('committed');
    return grant;
  };
  const list = async (history = native.history): Promise<ProjectCreationHistoryView> => {
    const result = await history.list(1);
    if (result.status !== 'ready') throw new Error('history unavailable');
    return result.view;
  };
  return {
    root,
    profile,
    parent,
    other,
    ...native,
    fresh,
    create,
    list,
    pick: (value: string | null) => {
      picked = value;
    },
  };
}
it('reauthorizes the original parent after restart and explicitly opens the original operation without creating again', async () => {
  const f = fixture();
  const old = await f.create();
  const file = path.join(f.parent, 'Fieldwork', 'project.sqlite');
  const before = fs.readFileSync(file);
  f.creator.revokeOwner(1);
  f.history.revokeOwner(1);
  const restarted = f.fresh();
  const view = await f.list(restarted.history);
  expect(view.entries).toHaveLength(1);
  expect(view.entries[0]!.title).toEqual({ und: 'Fieldwork' });
  expect(view).not.toHaveProperty('generation');
  expect(view.entries[0]).not.toHaveProperty('files');
  expect(await restarted.creator.open(1, old.grantId)).toEqual({ status: 'not-ready' });
  expect(await restarted.history.recover(2, view.reviewId, view.entries[0]!.key)).toEqual({
    status: 'stale',
  });
  f.pick(f.other);
  expect(await restarted.history.recover(1, view.reviewId, view.entries[0]!.key)).toEqual({
    status: 'unavailable',
  });
  expect(fs.readdirSync(f.other)).toEqual([]);
  expect(fs.readFileSync(file)).toEqual(before);
  f.pick(null);
  expect(await restarted.history.recover(1, view.reviewId, view.entries[0]!.key)).toEqual({
    status: 'cancelled',
  });
  f.pick(f.parent);
  const recovered = await restarted.history.recover(1, view.reviewId, view.entries[0]!.key);
  expect(recovered.status).toBe('granted');
  expect(liveDesktopSession()).toBeNull();
  if (recovered.status !== 'granted') throw new Error('not recovered');
  expect(recovered.result).toMatchObject({ state: 'committed', needsCleanup: false });
  expect(fs.readFileSync(file)).toEqual(before);
  expect((await restarted.creator.open(1, recovered.grantId)).status).toBe('opened');
  expect(fs.readFileSync(file)).toEqual(before);
  expect(fs.readdirSync(f.parent)).toEqual(['Fieldwork']);
});
it('requires every unknown acknowledgement, expires old capabilities and clears only private records', async () => {
  const f = fixture();
  const grant = await f.create();
  const file = path.join(f.parent, 'Fieldwork', 'project.sqlite');
  const before = fs.readFileSync(file);
  const privateRoot = new CreationFiles(f.profile).root;
  fs.writeFileSync(path.join(privateRoot, `${randomUUID()}.json`), '{broken');
  fs.writeFileSync(path.join(privateRoot, 'unknown.bin'), 'unreadable intent');
  const view = await f.list();
  const unknown = view.entries
    .filter((entry) => entry.state === 'unknown')
    .map((entry) => entry.key);
  expect(unknown).toHaveLength(2);
  expect(await f.history.change(1, view.reviewId, 'clear', unknown.slice(0, 1))).toEqual({
    status: 'unavailable',
  });
  expect(fs.readFileSync(file)).toEqual(before);
  expect(await f.history.change(1, view.reviewId, 'clear', unknown)).toEqual({ status: 'updated' });
  expect(await f.history.change(1, view.reviewId, 'clear', unknown)).toEqual({ status: 'stale' });
  expect(await f.creator.command(1, grant.grantId, 'resume')).toEqual({ state: 'expired' });
  expect((await f.list()).entries).toEqual([]);
  expect(fs.readFileSync(file)).toEqual(before);
});
it('rejects changed inventories and changed parent identity instead of claiming another directory', async () => {
  const f = fixture();
  await f.create();
  const view = await f.list();
  fs.writeFileSync(path.join(new CreationFiles(f.profile).root, 'new-unknown'), 'changed');
  expect(await f.history.recover(1, view.reviewId, view.entries[0]!.key)).toEqual({
    status: 'unavailable',
  });
  const latest = await f.list();
  fs.renameSync(f.parent, `${f.parent}-original`);
  fs.mkdirSync(f.parent);
  expect(
    await f.history.recover(
      1,
      latest.reviewId,
      latest.entries.find((entry) => entry.operationId !== null)!.key,
    ),
  ).toEqual({ status: 'unavailable' });
  expect(fs.readdirSync(f.parent)).toEqual([]);
});
it('does not abandon an active creation while the common coordinator is held', async () => {
  const f = fixture();
  await f.create();
  const files = new CreationFiles(f.profile);
  const core = new CreationHistory(files);
  const valid = JSON.parse(
    fs.readFileSync(
      path.join(
        files.root,
        fs.readdirSync(files.root).find((name) => /^[0-9a-f-]{36}\.json$/.test(name))!,
      ),
      'utf8',
    ),
  );
  valid.published = false;
  delete valid.terminalAt;
  fs.writeFileSync(path.join(files.root, `${valid.input.operationId}.json`), JSON.stringify(valid));
  const view = await f.list();
  const pending = files.locked(() =>
    f.history.change(1, view.reviewId, 'abandon', valid.input.operationId),
  );
  expect(await pending).toEqual({ status: 'unavailable' });
  expect(fs.existsSync(path.join(files.root, `${valid.input.operationId}.terminal.json`))).toBe(
    false,
  );
  expect(core.list(core.prepare()).entries[0]!.state).toBe('unresolved');
});
