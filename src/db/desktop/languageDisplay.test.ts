import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, expect, it } from 'vitest';
import { grantExchangePath } from '../../desktop/exchangePathGrant';
import type { LanguageDisplay } from '../../desktop/languageDisplay';
import { callDesktopSession } from './desktopCall';
import { restoreDailyBackup, saveDailyProjectBackup } from './dailyBackup';
import type { MetadataSnapshot } from './metadataSnapshot';
import { openProject } from './openProject';
import { createConfiguredProject, type ConfiguredManuscriptResult } from './projectCreation';
import {
  exportDesktopJym,
  exportDesktopManuscriptJyt,
  importDesktopJym,
  importDesktopJyt,
} from './projectExchange';
import type { MetadataUpdate } from './projectMetadata';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import type { historyState } from './sessionHistory';
import { readStoredUnit } from './units';

const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
const folderFor = (label: string) => {
  const folder = mkdtempSync(join(tmpdir(), `jieyu-display-${label}-`));
  roots.push(folder);
  return folder;
};
const row = (
  languageId: string,
  mode: LanguageDisplay['mode'],
  customValue: string | null = null,
): LanguageDisplay => ({ languageId, mode, customValue });
const language = (draftId: string, name: string, parentId?: string) => ({
  draftId,
  definition: { name: { und: name }, sourceType: 'user-custom' as const },
  ...(parentId === undefined
    ? {}
    : {
        parentId,
        varietyKind: parentId === 'root' ? ('dialect' as const) : ('vernacular' as const),
      }),
});
const created = (folder: string, languageDisplays?: unknown) => ({
  operationId: 'create',
  projectId: 'project',
  authorizedTarget: folder,
  title: { und: '合成项目' },
  objectLanguages: [{ languageId: 'bridge' }, { languageId: 'hill' }],
  workingLanguages: [{ languageId: 'root' }],
  newLanguages: [
    language('root', '卡朗语'),
    language('valley', '河谷话', 'root'),
    language('bridge', '石桥话', 'valley'),
    language('hill', '高地话', 'root'),
  ],
  ...(languageDisplays === undefined ? {} : { languageDisplays }),
});

function fixture(languageDisplays?: unknown) {
  const folder = folderFor('project');
  const project = openProject(folder);
  try {
    createConfiguredProject(project.db, created(folder, languageDisplays));
  } finally {
    project.close();
  }
  let { sessionId } = openDesktopSession(folder, [folder]);
  const call = <T = unknown>(method: string, args: unknown = {}) =>
    callDesktopSession(sessionId, method, args) as T;
  const read = () => call<MetadataSnapshot>('project.metadata.get', { id: 'project' });
  let operation = 0;
  const update = (patch: Partial<MetadataUpdate['patch']>) => {
    const current = read();
    return call<MetadataSnapshot>('project.metadata.update', {
      id: 'project',
      expectedRevision: current.revision,
      operationId: `update-${++operation}`,
      patch: {
        objectLanguages: current.objectLanguages,
        workingLanguages: current.workingLanguages,
        newLanguages: [],
        ...patch,
      },
    });
  };
  const move = (direction: 'undo' | 'redo') => {
    const state = (scopeId: string) =>
      call<ReturnType<typeof historyState>>('history.state', { scopeId });
    const frame = state('project/project')[direction].at(-1)!;
    call(`history.${direction}`, {
      scopeId: 'project/project',
      operationId: `${direction}-${++operation}`,
      frameId: frame.frameId,
      revisions: Object.fromEntries(frame.scopeIds.map((scope) => [scope, state(scope).revision])),
    });
  };
  return {
    folder,
    call,
    read,
    update,
    move,
    session: () => sessionId,
    db: () => requireDesktopSession(sessionId).db,
    reopen: () => {
      resetDesktopSessions();
      sessionId = openDesktopSession(folder, [folder]).sessionId;
    },
  };
}
const displaysIn = (folder: string) => {
  const project = openProject(folder);
  try {
    return project.db
      .prepare(
        'SELECT language_id AS languageId,display_mode AS mode,custom_value AS customValue FROM project_language_display ORDER BY language_id',
      )
      .all();
  } finally {
    project.close();
  }
};

it('stores creation settings under the registered ids and reads them back after reopening', () => {
  const f = fixture([row('bridge', 'custom', '  石桥卡朗语 '), row('hill', 'path')]);
  const saved = [row('bridge', 'custom', '石桥卡朗语'), row('hill', 'path')];
  expect(f.read().languageDisplays).toEqual(saved);
  f.reopen();
  expect(f.read().languageDisplays).toEqual(saved);
});

it('leaves a project without settings on the default and stores no row', () => {
  const f = fixture();
  expect(f.read().languageDisplays).toEqual([]);
  f.update({ title: '改名' });
  expect(f.read().languageDisplays).toEqual([]);
});

it.each([
  ['blank custom name', [row('bridge', 'custom', '  ')], 'display name is missing'],
  ['invisible custom name', [row('bridge', 'custom', '\u200b\u0085')], 'display name is missing'],
  ['broken character', [row('bridge', 'custom', '石\ud800')], 'unusable characters'],
  ['name outside custom mode', [row('bridge', 'root', '名称')], 'needs the custom mode'],
  ['unknown mode', [{ languageId: 'bridge', mode: 'parent' }], 'display mode is invalid'],
  ['duplicate language', [row('bridge', 'path'), row('bridge', 'root')], 'is duplicated'],
  ['unregistered language', [row('absent', 'path')], 'outside the project directory'],
])('rejects creation with a %s and writes no project', (_name, displays, message) => {
  const folder = folderFor('rejected');
  const project = openProject(folder);
  try {
    expect(() => createConfiguredProject(project.db, created(folder, displays))).toThrow(message);
    expect(project.db.prepare('SELECT * FROM project').all()).toEqual([]);
  } finally {
    project.close();
  }
});

it('changes only listed languages, keeps hidden settings on other saves, and replays across reopen', () => {
  const f = fixture([row('hill', 'path')]);
  const before = f.read();
  f.update({ languageDisplays: [row('bridge', 'custom', '石桥卡朗语')] });
  const both = [row('bridge', 'custom', '石桥卡朗语'), row('hill', 'path')];
  expect(f.read().languageDisplays).toEqual(both);
  // A save that never mentions display names, as with the entry switched off.
  f.update({ title: '无关修改' });
  expect(f.read().languageDisplays).toEqual(both);
  f.move('undo');
  expect(f.read().languageDisplays).toEqual(both);
  f.move('undo');
  expect(f.read()).toMatchObject({
    title: before.title,
    languageDisplays: before.languageDisplays,
  });
  f.move('redo');
  expect(f.read().languageDisplays).toEqual(both);
  f.reopen();
  expect(f.read().languageDisplays).toEqual(both);
});

it('does not advance the revision when the submitted setting is already saved', () => {
  const f = fixture([row('hill', 'path')]);
  const { revision } = f.read();
  expect(f.update({ languageDisplays: [row('hill', 'path')] }).revision).toBe(revision);
});

it('keeps a custom name through registered renames and the loss of every role', () => {
  const f = fixture([row('bridge', 'custom', '石桥卡朗语'), row('root', 'custom', '卡朗')]);
  const saved = f.read().languageDisplays;
  for (const [id, value] of [
    ['root', '新卡朗语'],
    ['bridge', '新石桥话'],
  ])
    f.call('catalog.updateLanguage', { id, locale: 'und', value, operationId: `rename-${id}` });
  expect(f.read().languageDisplays).toEqual(saved);
  f.update({
    objectLanguages: [{ languageId: 'hill', orthographyId: null }],
    workingLanguages: [{ languageId: 'hill', orthographyId: null }],
  });
  f.reopen();
  expect(f.read().languageDisplays).toEqual(saved);
});

it('drops a setting only with the registration and restores both in one undo', () => {
  const f = fixture([row('bridge', 'custom', '石桥卡朗语'), row('hill', 'path')]);
  const saved = f.read().languageDisplays;
  const bridge = f.call<{ revision: number }>('catalog.getLanguage', { id: 'bridge' });
  const removal = {
    objectLanguages: [{ languageId: 'hill', orthographyId: null }],
    removeLanguages: [{ id: 'bridge', expectedRevision: bridge.revision }],
  };
  expect(() => f.update({ ...removal, languageDisplays: [row('bridge', 'path')] })).toThrow(
    'outside the project directory',
  );
  expect(f.read().languageDisplays).toEqual(saved);
  f.update(removal);
  expect(f.read().languageDisplays).toEqual([row('hill', 'path')]);
  f.move('undo');
  expect(f.read().languageDisplays).toEqual(saved);
  f.move('redo');
  f.reopen();
  expect(f.read().languageDisplays).toEqual([row('hill', 'path')]);
  expect(f.call('catalog.getLanguage', { id: 'bridge' })).toBeNull();
});

it('names a language registered in the same save and removes the setting on undo', () => {
  const f = fixture();
  f.update({
    newLanguages: [language('ferry', '渡口话', 'valley')],
    languageDisplays: [row('ferry', 'custom', '渡口卡朗语')],
  });
  expect(f.read().languageDisplays).toEqual([row('ferry', 'custom', '渡口卡朗语')]);
  f.move('undo');
  expect(f.read().languageDisplays).toEqual([]);
  expect(f.call('catalog.getLanguage', { id: 'ferry' })).toBeNull();
  f.move('redo');
  f.reopen();
  expect(f.read().languageDisplays).toEqual([row('ferry', 'custom', '渡口卡朗语')]);
});

it('refuses display settings on a manuscript', () => {
  const f = fixture();
  const roles = {
    objectLanguages: [{ languageId: 'hill' }],
    workingLanguages: [{ languageId: 'root' }],
  };
  const { manuscript } = f.call<ConfiguredManuscriptResult>('manuscripts.createConfigured', {
    title: { und: '文稿' },
    mode: 'text',
    assetId: null,
    ...roles,
    newLanguages: [],
    operationId: 'manuscript',
  });
  const current = f.call<MetadataSnapshot>('manuscripts.metadata.get', { id: manuscript.id });
  expect(current).not.toHaveProperty('languageDisplays');
  expect(() =>
    f.call('manuscripts.metadata.update', {
      id: manuscript.id,
      expectedRevision: current.revision,
      expectedGeneration: current.lifecycleGeneration,
      operationId: 'manuscript-display',
      patch: { ...roles, newLanguages: [], languageDisplays: [row('hill', 'path')] },
    }),
  ).toThrow();
});

it('restores settings from a project package, a backup and a daily backup, and trims a single manuscript', () => {
  const settings = [
    row('bridge', 'custom', '石桥卡朗语'),
    row('hill', 'path'),
    row('root', 'custom', '卡朗'),
  ];
  const f = fixture(settings);
  const { manuscript } = f.call<ConfiguredManuscriptResult>('manuscripts.createConfigured', {
    title: { und: '高地口述' },
    mode: 'text',
    assetId: null,
    objectLanguages: [{ languageId: 'hill' }],
    workingLanguages: [{ languageId: 'root' }],
    newLanguages: [],
    operationId: 'manuscript',
  });
  const single = exportDesktopManuscriptJyt(f.db(), [manuscript.id]);
  const exchange = exportDesktopJym(f.db(), f.folder);
  const backup = exportDesktopJym(f.db(), f.folder, 'backup');
  const backupDir = folderFor('daily');
  saveDailyProjectBackup({
    db: f.db(),
    folder: f.folder,
    backupDir,
    now: new Date(2026, 11, 24, 12),
  });
  resetDesktopSessions();

  for (const bytes of [exchange, backup]) {
    const target = folderFor('restored');
    importDesktopJym(target, bytes);
    expect(displaysIn(target)).toEqual(settings);
  }
  const daily = folderFor('daily-restored');
  restoreDailyBackup({ backupDir, day: '2026-12-24', destination: daily });
  expect(displaysIn(daily)).toEqual(settings);

  const trimmed = folderFor('single');
  importDesktopJyt(trimmed, single);
  expect(displaysIn(trimmed)).toEqual([row('hill', 'path'), row('root', 'custom', '卡朗')]);
  expect(strFromU8(unzipSync(single)['data/project.json']!)).not.toContain('石桥卡朗语');
}, 15_000);

it('rejects a package with an unusable display setting and installs nothing', () => {
  const f = fixture([row('bridge', 'custom', '石桥卡朗语')]);
  const bytes = exportDesktopJym(f.db(), f.folder);
  resetDesktopSessions();
  for (const change of [
    { custom_value: '\t' },
    { custom_value: null },
    { display_mode: 'parent' },
    { language_id: 'absent' },
  ]) {
    const files = unzipSync(bytes);
    const data = JSON.parse(strFromU8(files['data/project.json']!)) as {
      tables: { project_language_display: Record<string, unknown>[] };
    };
    Object.assign(data.tables.project_language_display[0]!, change);
    files['data/project.json'] = strToU8(JSON.stringify(data));
    const target = folderFor('broken');
    expect(() => importDesktopJym(target, zipSync(files))).toThrow();
    expect(readdirSync(target)).toEqual([]);
  }
});

it('orders settings the same way on every read, so an unchanged save adds no revision', () => {
  const folder = folderFor('order');
  const project = openProject(folder);
  const ids = ['id-\uffee', 'id-\u{1f600}'];
  try {
    createConfiguredProject(project.db, {
      ...created(
        folder,
        ids.map((id) => row(id, 'path')),
      ),
      objectLanguages: ids.map((languageId) => ({ languageId })),
      workingLanguages: [{ languageId: ids[0] }],
      newLanguages: ids.map((id, index) => language(id, `语言${index}`)),
    });
  } finally {
    project.close();
  }
  const { sessionId } = openDesktopSession(folder, [folder]);
  const before = callDesktopSession(sessionId, 'project.metadata.get', {
    id: 'project',
  }) as MetadataSnapshot;
  const after = callDesktopSession(sessionId, 'project.metadata.update', {
    id: 'project',
    expectedRevision: before.revision,
    operationId: 'unchanged',
    patch: {
      objectLanguages: before.objectLanguages,
      workingLanguages: before.workingLanguages,
      newLanguages: [],
      languageDisplays: before.languageDisplays,
    },
  }) as MetadataSnapshot;
  expect(after.revision).toBe(before.revision);
});

it('imports an annotation file into a project that has display settings', () => {
  const settings = [
    row('bridge', 'custom', '石桥卡朗语'),
    row('hill', 'path'),
    row('root', 'root'),
  ];
  const f = fixture(settings);
  const source = folderFor('annotation');
  const file = join(source, 'story.TextGrid');
  writeFileSync(join(source, 'story.wav'), 'synthetic');
  writeFileSync(
    file,
    `File type = "ooTextFile"
Object class = "TextGrid"

xmin = 0
xmax = 1
tiers? <exists>
size = 1
item []:
    item [1]:
        class = "IntervalTier"
        name = "tx"
        xmin = 0
        xmax = 1
        intervals: size = 1
        intervals [1]:
            xmin = 0
            xmax = 1
            text = "合成句子"
`,
  );
  const roles = join(source, 'roles.txt');
  writeFileSync(roles, 'tx 转写\n');
  expect(
    f.call('exchange.importFile', {
      grantId: grantExchangePath(f.session(), file, 'import'),
      rolesGrantId: grantExchangePath(f.session(), roles, 'import-roles'),
      operationId: 'import',
      configuration: {
        title: { und: '导入稿' },
        objectLanguageId: 'hill',
        workingLanguageId: 'root',
        fieldValues: {},
        layerFieldValues: {},
      },
    }),
  ).toMatchObject({ written: 1 });
  f.reopen();
  expect(f.read().languageDisplays).toEqual(settings);
  const [unit] = f.db().prepare('SELECT id FROM units').all() as { id: string }[];
  expect(readStoredUnit(f.db(), unit!.id)).toMatchObject({ text: '合成句子' });
  expect(f.db().prepare('SELECT language_id AS id FROM layers').all()).toEqual([{ id: 'hill' }]);
});
