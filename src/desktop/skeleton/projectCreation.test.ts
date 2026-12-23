import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { ProjectCreation } from './projectCreation';
import { executeProjectCreation } from './projectCreationCommands';
import { CreationHistory } from './projectCreationHistory';
import { fileDeviceInode, CreationFiles } from './projectCreationFiles';
import { PROJECT_CREATION_MARKER_NAME } from './projectLock';
import { openProject } from '../../db/desktop/openProject';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});
function fixture() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'jieyu-publish-')));
  roots.push(root);
  const profile = path.join(root, 'profile');
  const parent = path.join(root, 'projects');
  fs.mkdirSync(profile);
  fs.mkdirSync(parent);
  const input = {
    operationId: randomUUID(),
    projectId: randomUUID(),
    authorizedTarget: path.join(parent, 'project'),
    title: { und: 'Fieldwork' },
    objectLanguages: [{ languageId: 'karang' }],
    workingLanguages: [{ languageId: 'karang' }],
    newLanguages: [
      { draftId: 'karang', definition: { name: { und: 'Karang' }, sourceType: 'user-custom' } },
    ],
  };
  const generation = new CreationHistory(new CreationFiles(profile)).prepare();
  const authority = { parent, identity: fileDeviceInode(parent), generation };
  const engine = new ProjectCreation(profile);
  return { profile, parent, input, authority, engine };
}
function interrupted(step: string) {
  return {
    checkpoint: (current: string) => {
      if (current === step) throw new Error('interrupted');
    },
  };
}
it('publishes exclusively, reloads the configured database and replays without changing its bytes', () => {
  const f = fixture();
  expect(() => f.engine.create({ ...f.input, shortCode: 'OLD' }, f.authority)).toThrow();
  expect(fs.existsSync(f.input.authorizedTarget)).toBe(false);
  expect(f.engine.create(f.input, f.authority)).toMatchObject({
    state: 'committed',
    needsCleanup: false,
  });
  const file = path.join(f.input.authorizedTarget, 'project.sqlite');
  expect(fs.statSync(file).nlink).toBe(1);
  const project = openProject(f.input.authorizedTarget);
  for (const table of ['project', 'manuscripts', 'project_assets']) {
    expect(
      project.db
        .prepare(
          `SELECT name FROM pragma_table_info(?) WHERE name IN ('short_code','serial','number_kind')`,
        )
        .all(table),
    ).toEqual([]);
  }
  expect(project.db.prepare('SELECT id FROM project').get()).toEqual({ id: f.input.projectId });
  expect(project.db.prepare('SELECT COUNT(*) AS n FROM project_languages').get()).toEqual({ n: 2 });
  project.close();
  const bytes = fs.readFileSync(file);
  expect(f.engine.create(f.input, f.authority, true)).toMatchObject({ state: 'committed' });
  expect(fs.readFileSync(file).equals(bytes)).toBe(true);
});
it.each([
  ['intent', 'not-submitted'],
  ['mkdir', 'unknown'],
  ['marker', 'unknown'],
  ['owner', 'incomplete'],
  ['schema', 'incomplete'],
  ['transaction', 'incomplete'],
  ['committed', 'staged'],
  ['publishing', 'unknown'],
  ['linked', 'committed'],
  ['unlinked', 'committed'],
  ['host-recorded', 'committed'],
  ['marker-removed', 'committed'],
])('classifies an exception at %s as %s without guessing', (step, expected) => {
  const f = fixture();
  expect(() =>
    new ProjectCreation(f.profile, interrupted(step)).create(f.input, f.authority),
  ).toThrow('interrupted');
  expect(f.engine.inspect(f.input, f.authority).state).toBe(expected);
  if (['incomplete', 'staged', 'committed', 'not-submitted'].includes(expected))
    expect(f.engine.create(f.input, f.authority, true)).toMatchObject({ state: 'committed' });
});
it('records actual ENOTSUP from link, keeps staging, and refuses another attempt at this location', () => {
  const f = fixture();
  const intent = path.join(
    f.profile,
    'preferences',
    'project-creations',
    `${f.input.operationId}.json`,
  );
  let attemptId: string | undefined;
  const link = vi.fn(() => {
    const record = JSON.parse(fs.readFileSync(intent, 'utf8'));
    expect(record.publicationAttempted).toBe(true);
    expect(record.publicationAttemptId).toMatch(/^[0-9a-f-]{36}$/);
    attemptId = record.publicationAttemptId;
    throw Object.assign(new Error('unsupported'), { code: 'ENOTSUP' });
  });
  const engine = new ProjectCreation(f.profile, { link });
  expect(engine.create(f.input, f.authority)).toEqual({ state: 'staged', failure: 'ENOTSUP' });
  expect(f.engine.inspect(f.input, f.authority)).toEqual({ state: 'staged', failure: 'ENOTSUP' });
  expect(engine.create(f.input, f.authority, true)).toEqual({
    state: 'staged',
    failure: 'ENOTSUP',
  });
  expect(link).toHaveBeenCalledTimes(1);
  expect(JSON.parse(fs.readFileSync(intent, 'utf8')).publicationFailure.attemptId).toBe(attemptId);
  expect(fs.existsSync(path.join(f.input.authorizedTarget, 'project.sqlite'))).toBe(false);
});
it('keeps ambiguous link errors unknown; a successful link with a lost acknowledgement is recoverable', () => {
  for (const linked of [false, true]) {
    const f = fixture();
    const engine = new ProjectCreation(f.profile, {
      link: (from, to) => {
        if (linked) fs.linkSync(from, to);
        throw Object.assign(new Error('lost'), { code: 'EIO' });
      },
    });
    expect(() => engine.create(f.input, f.authority)).toThrow('lost');
    expect(f.engine.inspect(f.input, f.authority).state).toBe(linked ? 'committed' : 'unknown');
    if (linked)
      expect(f.engine.create(f.input, f.authority, true)).toMatchObject({ needsCleanup: false });
  }
});
it('cancels only an uncommitted owned directory and abandons unknown without deleting files', () => {
  const f = fixture();
  expect(() =>
    new ProjectCreation(f.profile, interrupted('owner')).create(f.input, f.authority),
  ).toThrow();
  expect(f.engine.cancel(f.input, f.authority)).toEqual({ state: 'cancelled' });
  expect(fs.existsSync(f.input.authorizedTarget)).toBe(false);
  const g = fixture();
  expect(() =>
    new ProjectCreation(g.profile, interrupted('publishing')).create(g.input, g.authority),
  ).toThrow();
  const names = fs.readdirSync(g.input.authorizedTarget);
  expect(g.engine.cancel(g.input, g.authority).state).toBe('unknown');
  expect(g.engine.abandon(g.input, g.authority)).toEqual({ state: 'abandoned' });
  expect(fs.readdirSync(g.input.authorizedTarget)).toEqual(names);
  expect(g.engine.inspect(g.input, g.authority)).toEqual({ state: 'abandoned' });
});
it('refuses foreign entries, extra hard links and changed authorization', () => {
  const f = fixture();
  expect(() =>
    new ProjectCreation(f.profile, interrupted('owner')).create(f.input, f.authority),
  ).toThrow();
  fs.writeFileSync(path.join(f.input.authorizedTarget, 'foreign'), 'preserve');
  expect(f.engine.inspect(f.input, f.authority).state).toBe('unknown');
  expect(() => f.engine.create(f.input, { ...f.authority, identity: 'wrong' })).toThrow(
    'authorization',
  );
  const g = fixture();
  g.engine.create(g.input, g.authority);
  fs.linkSync(path.join(g.input.authorizedTarget, 'project.sqlite'), path.join(g.parent, 'alias'));
  expect(g.engine.inspect(g.input, g.authority).state).toBe('unknown');
});
it('does not let normal open initialize a directory bearing even a broken creation marker', () => {
  const f = fixture();
  fs.mkdirSync(f.input.authorizedTarget);
  const marker = path.join(f.input.authorizedTarget, PROJECT_CREATION_MARKER_NAME);
  fs.symlinkSync(path.join(f.parent, 'missing'), marker);
  expect(() => openProject(f.input.authorizedTarget)).toThrow('creation');
  expect(fs.readdirSync(f.input.authorizedTarget)).toEqual([path.basename(marker)]);
});

it('refuses inspection and abandonment while another creator holds the coordinator', () => {
  const f = fixture();
  const engine = new ProjectCreation(f.profile, {
    checkpoint: (step) => {
      if (step !== 'owner') return;
      expect(f.engine.inspect(f.input, f.authority)).toEqual({
        state: 'unknown',
        reason: 'creator-busy',
      });
      expect(() => f.engine.abandon(f.input, f.authority)).toThrow('coordinator busy');
    },
  });
  expect(engine.create(f.input, f.authority)).toMatchObject({ state: 'committed' });
});

it('keeps committed staging on cancel and rejects a changed request before publication', () => {
  const f = fixture();
  expect(() =>
    new ProjectCreation(f.profile, interrupted('committed')).create(f.input, f.authority),
  ).toThrow();
  const file = path.join(f.input.authorizedTarget, `.${f.input.operationId}.project.sqlite.tmp`);
  const bytes = fs.readFileSync(file);
  expect(f.engine.cancel(f.input, f.authority)).toEqual({ state: 'staged' });
  expect(() => f.engine.create({ ...f.input, title: { und: 'Other' } }, f.authority)).toThrow(
    'conflicts',
  );
  expect(fs.readFileSync(file).equals(bytes)).toBe(true);
});

it.each(['directory', 'file', 'symlink'])(
  'rejects a fresh occupied %s without changing it or leaving an unresolved record',
  (kind) => {
    const f = fixture();
    const target = f.input.authorizedTarget;
    if (kind === 'directory') {
      fs.mkdirSync(target);
      fs.writeFileSync(path.join(target, 'keep'), 'original');
    } else if (kind === 'file') fs.writeFileSync(target, 'original');
    else fs.symlinkSync(f.parent, target);
    const before = fs.lstatSync(target);
    const reply = executeProjectCreation(f.profile, {
      action: 'create',
      input: f.input,
      authority: f.authority,
    });
    expect(reply).toEqual({ state: 'rejected', code: 'target-exists' });
    expect(fs.lstatSync(target).ino).toBe(before.ino);
    if (kind === 'directory') expect(fs.readdirSync(target)).toEqual(['keep']);
    else if (kind === 'file') expect(fs.readFileSync(target, 'utf8')).toBe('original');
    else expect(fs.readlinkSync(target)).toBe(f.parent);
    expect(f.engine.inspect(f.input, f.authority)).toEqual({ state: 'cancelled' });
  },
);

it('keeps a resumed intent ambiguous when its unrecorded directory already exists', () => {
  const f = fixture();
  expect(() =>
    new ProjectCreation(f.profile, interrupted('mkdir')).create(f.input, f.authority),
  ).toThrow('interrupted');
  expect(
    executeProjectCreation(f.profile, { action: 'resume', input: f.input, authority: f.authority }),
  ).toMatchObject({ state: 'unknown' });
  expect(f.engine.inspect(f.input, f.authority)).toEqual({ state: 'unknown' });
  expect(fs.existsSync(f.input.authorizedTarget)).toBe(true);
});

it('rejects an unregistered language before creating a project directory', () => {
  const f = fixture();
  const input = {
    ...f.input,
    objectLanguages: [{ languageId: 'missing' }],
    workingLanguages: [{ languageId: 'missing' }],
  };
  expect(
    executeProjectCreation(f.profile, { action: 'create', input, authority: f.authority }),
  ).toEqual({ state: 'rejected', code: 'invalid-request' });
  expect(fs.readdirSync(f.parent)).toEqual([]);
  expect(fs.readdirSync(f.profile).filter((name) => name !== 'generation.json')).not.toContain(
    `${input.operationId}.json`,
  );
});
