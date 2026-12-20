import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { ProjectCreation } from './projectCreation';
import { CreationFiles, fileDeviceInode } from './projectCreationFiles';
import { CreationHistory } from './projectCreationHistory';
import { openProject } from '../../db/desktop/openProject';

const roots: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});
function fixture() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'jieyu-creation-history-')));
  roots.push(root);
  const profile = path.join(root, 'profile');
  const parent = path.join(root, 'projects');
  fs.mkdirSync(profile);
  fs.mkdirSync(parent);
  const files = new CreationFiles(profile);
  const history = new CreationHistory(files);
  const generation = history.prepare();
  const authority = { parent, identity: fileDeviceInode(parent), generation };
  const input = {
    operationId: randomUUID(),
    projectId: randomUUID(),
    authorizedTarget: path.join(parent, 'project'),
    title: { und: 'Private project title' },
    objectLanguages: [{ languageId: 'karang' }],
    workingLanguages: [{ languageId: 'karang' }],
    newLanguages: [
      { draftId: 'karang', definition: { name: { und: 'Karang' }, sourceType: 'user-custom' } },
    ],
  };
  const engine = new ProjectCreation(profile);
  const intent = path.join(files.root, `${input.operationId}.json`);
  const terminal = path.join(files.root, `${input.operationId}.terminal.json`);
  return {
    root,
    profile,
    parent,
    files,
    history,
    authority,
    input,
    engine,
    intent,
    terminal,
    generation,
  };
}
function stopAt(step: string) {
  return (at: string) => {
    if (step === at) throw new Error('interrupted');
  };
}
const NINETY_DAYS = 90 * 24 * 60 * 60 * 1000;

it.each(['extra-alias', 'marker-mismatch'])(
  'still abandons unverified %s without changing project files',
  (fault) => {
    const f = fixture();
    expect(() =>
      new ProjectCreation(f.profile, { checkpoint: stopAt('linked') }).create(f.input, f.authority),
    ).toThrow('interrupted');
    const final = path.join(f.input.authorizedTarget, 'project.sqlite');
    if (fault === 'extra-alias') fs.linkSync(final, path.join(f.parent, 'extra.sqlite'));
    else fs.writeFileSync(path.join(f.input.authorizedTarget, '.jieyu-creation.json'), '{}');
    expect(f.engine.inspect(f.input, f.authority)).toMatchObject({ state: 'unknown' });
    const before = fs.readFileSync(final);
    const names = fs.readdirSync(f.input.authorizedTarget);
    f.history.abandon(f.history.list(f.generation), f.input.operationId);
    expect(f.engine.inspect(f.input, f.authority)).toEqual({ state: 'abandoned' });
    expect(fs.readdirSync(f.input.authorizedTarget)).toEqual(names);
    expect(fs.readFileSync(final).equals(before)).toBe(true);
  },
);

it.each(['linked', 'unlinked', 'host-recorded'])(
  'keeps %s committed creation recoverable when abandonment is requested',
  (step) => {
    const f = fixture();
    expect(() =>
      new ProjectCreation(f.profile, { checkpoint: stopAt(step) }).create(f.input, f.authority),
    ).toThrow('interrupted');
    expect(f.engine.inspect(f.input, f.authority)).toMatchObject({
      state: 'committed',
      needsCleanup: true,
    });
    expect(() => f.history.abandon(f.history.list(f.generation), f.input.operationId)).toThrow(
      'committed',
    );
    expect(f.engine.abandon(f.input, f.authority)).toMatchObject({
      state: 'committed',
      needsCleanup: true,
    });
    expect(fs.existsSync(f.terminal)).toBe(false);
    expect(f.engine.create(f.input, f.authority, true)).toMatchObject({
      state: 'committed',
      needsCleanup: false,
    });
    const opened = openProject(f.input.authorizedTarget);
    expect(opened.db.prepare('SELECT id FROM project').get()).toEqual({ id: f.input.projectId });
    opened.close();
  },
);

it('compresses only after 90 days, preserves deduplication and never reads or changes the project', () => {
  const f = fixture();
  f.engine.create(f.input, f.authority);
  const before = fs.readFileSync(path.join(f.input.authorizedTarget, 'project.sqlite'));
  const record = JSON.parse(fs.readFileSync(f.intent, 'utf8'));
  const clock = vi.spyOn(Date, 'now').mockReturnValue(record.terminalAt + NINETY_DAYS - 1);
  expect(f.history.compact(f.generation)).toBe(0);
  expect(f.history.list(f.generation).entries[0]?.terminalAt).toBe(record.terminalAt);
  clock.mockReturnValue(record.terminalAt + NINETY_DAYS);
  expect(new CreationHistory(new CreationFiles(f.profile)).compact(f.generation)).toBe(1);
  expect(fs.existsSync(f.intent)).toBe(false);
  const tombstone = fs.readFileSync(f.terminal, 'utf8');
  expect(Object.keys(JSON.parse(tombstone)).sort()).toEqual([
    'digest',
    'operationId',
    'schemaVersion',
    'state',
    'terminalAt',
  ]);
  expect(tombstone).not.toContain(f.parent);
  expect(tombstone).not.toContain('Private project title');
  expect(f.engine.inspect(f.input, f.authority)).toEqual({ state: 'closed-committed' });
  expect(f.engine.abandon(f.input, f.authority)).toEqual({ state: 'closed-committed' });
  expect(() => f.engine.create(f.input, f.authority)).toThrow('closed');
  expect(
    fs.readFileSync(path.join(f.input.authorizedTarget, 'project.sqlite')).equals(before),
  ).toBe(true);
});
it.each(['owner', 'committed', 'publishing', 'host-recorded'])(
  'never ages out %s without a durable completed terminal',
  (step) => {
    const f = fixture();
    expect(() =>
      new ProjectCreation(f.profile, { checkpoint: stopAt(step) }).create(f.input, f.authority),
    ).toThrow('interrupted');
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + NINETY_DAYS * 3);
    const bytes = fs.readFileSync(f.intent);
    expect(f.history.compact(f.generation)).toBe(0);
    expect(fs.readFileSync(f.intent).equals(bytes)).toBe(true);
    expect(() => f.history.clear(f.history.list(f.generation), [])).toThrow('unresolved');
  },
);
it('abandons a broken intent by reviewed identity without reconstructing a request or touching residual files', () => {
  const f = fixture();
  expect(() =>
    new ProjectCreation(f.profile, { checkpoint: stopAt('publishing') }).create(
      f.input,
      f.authority,
    ),
  ).toThrow();
  const stage = path.join(f.input.authorizedTarget, `.${f.input.operationId}.project.sqlite.tmp`);
  const bytes = fs.readFileSync(stage);
  fs.writeFileSync(f.intent, '{broken');
  f.history.abandon(f.history.list(f.generation), f.input.operationId);
  expect(fs.readFileSync(f.intent, 'utf8')).toBe('{broken');
  expect(f.engine.inspect(f.input, f.authority)).toEqual({ state: 'abandoned' });
  const end = JSON.parse(fs.readFileSync(f.terminal, 'utf8'));
  expect(end.digest).toBe(null);
  vi.spyOn(Date, 'now').mockReturnValue(end.terminalAt + NINETY_DAYS);
  expect(f.history.compact(f.generation)).toBe(1);
  expect(fs.readFileSync(stage).equals(bytes)).toBe(true);
  expect(f.engine.inspect(f.input, f.authority)).toEqual({ state: 'abandoned' });
});
it('persists a tombstone before removing the full intent, including after interruption', () => {
  const f = fixture();
  f.engine.create(f.input, f.authority);
  const record = JSON.parse(fs.readFileSync(f.intent, 'utf8'));
  vi.spyOn(Date, 'now').mockReturnValue(record.terminalAt + NINETY_DAYS);
  expect(() =>
    new CreationHistory(f.files, stopAt('history-tombstone')).compact(f.generation),
  ).toThrow();
  expect(fs.existsSync(f.intent)).toBe(true);
  expect(fs.existsSync(f.terminal)).toBe(true);
  expect(f.engine.inspect(f.input, f.authority)).toEqual({ state: 'closed-committed' });
  expect(f.history.compact(f.generation)).toBe(1);
});
it.each(['history-generation-rotated', 'history-entry-removed'])(
  'revokes old commands before deletion and resumes a clear interrupted at %s',
  (step) => {
    const f = fixture();
    f.engine.create(f.input, f.authority);
    const before = fs.readFileSync(path.join(f.input.authorizedTarget, 'project.sqlite'));
    expect(() =>
      new CreationHistory(f.files, stopAt(step)).clear(f.history.list(f.generation), []),
    ).toThrow();
    expect(() => f.engine.create(f.input, f.authority)).toThrow('generation expired');
    expect(f.engine.inspect(f.input, f.authority)).toEqual({ state: 'expired' });
    expect(
      f.engine.inspect(f.input, { ...f.authority, parent: path.join(f.root, 'missing') }),
    ).toEqual({ state: 'expired' });
    const restarted = new CreationHistory(new CreationFiles(f.profile));
    const next = restarted.prepare();
    expect(next).not.toBe(f.generation);
    expect(restarted.list(next).entries).toEqual([]);
    const moved = path.join(f.parent, 'moved');
    fs.renameSync(f.input.authorizedTarget, moved);
    expect(() => f.engine.create(f.input, f.authority)).toThrow('generation expired');
    expect(fs.existsSync(f.input.authorizedTarget)).toBe(false);
    expect(fs.readFileSync(path.join(moved, 'project.sqlite')).equals(before)).toBe(true);
    const fresh = { ...f.input, operationId: randomUUID(), projectId: randomUUID() };
    expect(f.engine.create(fresh, { ...f.authority, generation: next })).toMatchObject({
      state: 'committed',
    });
  },
);
it('requires an unchanged review and individual acknowledgement of corrupt or unknown records', () => {
  const f = fixture();
  f.engine.create(f.input, f.authority);
  const old = f.history.list(f.generation);
  const odd = path.join(f.files.root, 'unknown-record.json');
  fs.writeFileSync(odd, '{unknown');
  expect(() => f.history.clear(old, [])).toThrow('review expired');
  const review = f.history.list(f.generation);
  expect(() => f.history.clear(review, [])).toThrow('individual acknowledgement');
  expect(fs.readFileSync(odd, 'utf8')).toBe('{unknown');
  f.history.clear(review, ['unknown-record.json']);
  expect(f.history.prepare()).not.toBe(f.generation);
});
it('refuses abandon and clear while a creator holds the same coordination lock', () => {
  const f = fixture();
  const engine = new ProjectCreation(f.profile, {
    checkpoint: (step) => {
      if (step !== 'owner') return;
      expect(() => f.history.list(f.generation)).toThrow('coordinator busy');
      expect(() =>
        f.history.abandon({ generation: f.generation, revision: '' }, f.input.operationId),
      ).toThrow('coordinator busy');
    },
  });
  expect(engine.create(f.input, f.authority)).toMatchObject({ state: 'committed' });
});
it('preserves an unreadable generation and refuses automatic replacement or cleanup', () => {
  const f = fixture();
  const file = path.join(f.files.root, 'generation.json');
  fs.writeFileSync(file, '{broken');
  expect(() => f.history.prepare()).toThrow();
  expect(() => f.history.list(f.generation)).toThrow();
  expect(fs.readFileSync(file, 'utf8')).toBe('{broken');
});

it('archives cancellation without recreating its removed directory', () => {
  const f = fixture();
  expect(() =>
    new ProjectCreation(f.profile, { checkpoint: stopAt('owner') }).create(f.input, f.authority),
  ).toThrow();
  expect(f.engine.cancel(f.input, f.authority)).toEqual({ state: 'cancelled' });
  const record = JSON.parse(fs.readFileSync(f.intent, 'utf8'));
  vi.spyOn(Date, 'now').mockReturnValue(record.terminalAt + NINETY_DAYS);
  expect(f.history.compact(f.generation)).toBe(1);
  expect(f.engine.inspect(f.input, f.authority)).toEqual({ state: 'cancelled' });
  expect(fs.existsSync(f.input.authorizedTarget)).toBe(false);
});
it('preserves broken or unknown terminal formats instead of aging or silently deleting them', () => {
  const f = fixture();
  f.engine.create(f.input, f.authority);
  fs.writeFileSync(f.terminal, JSON.stringify({ schemaVersion: 999, state: 'abandoned' }));
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + NINETY_DAYS * 3);
  const bytes = fs.readFileSync(f.terminal);
  expect(f.history.compact(f.generation)).toBe(0);
  const review = f.history.list(f.generation);
  expect(review.entries[0]?.state).toBe('unknown');
  expect(() => f.history.clear(review, [])).toThrow('individual acknowledgement');
  expect(fs.readFileSync(f.terminal).equals(bytes)).toBe(true);
});
it('never follows unknown symlinks and rejects a clear manifest escaping the private directory', () => {
  const f = fixture();
  const outside = path.join(f.root, 'preserve');
  fs.writeFileSync(outside, 'preserve');
  const alias = path.join(f.files.root, 'unknown-link');
  fs.symlinkSync(outside, alias);
  f.history.clear(f.history.list(f.generation), ['unknown-link']);
  expect(fs.readFileSync(outside, 'utf8')).toBe('preserve');
  const next = f.history.prepare();
  fs.writeFileSync(
    path.join(f.files.root, 'generation.json'),
    JSON.stringify({ schemaVersion: 1, generation: next, pendingClear: ['../../preserve'] }),
  );
  expect(() => f.history.prepare()).toThrow('unreadable');
  expect(fs.readFileSync(outside, 'utf8')).toBe('preserve');
});

it('does not compact a terminal receipt whose digest conflicts with a readable intent', () => {
  const f = fixture();
  f.engine.create(f.input, f.authority);
  const record = JSON.parse(fs.readFileSync(f.intent, 'utf8'));
  fs.writeFileSync(
    f.terminal,
    JSON.stringify({
      schemaVersion: 1,
      operationId: f.input.operationId,
      digest: '0'.repeat(64),
      state: 'closed-committed',
      terminalAt: record.terminalAt,
    }),
  );
  vi.spyOn(Date, 'now').mockReturnValue(record.terminalAt + NINETY_DAYS);
  expect(f.history.list(f.generation).entries[0]?.state).toBe('unknown');
  expect(f.history.compact(f.generation)).toBe(0);
  expect(fs.existsSync(f.intent)).toBe(true);
});
