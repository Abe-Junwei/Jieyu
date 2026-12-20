import { listDefinitions, createDefinition, setFieldValue, readFieldValue } from './customFields';
import { analysisGraphFingerprint } from '../../annotation/analysisGraphDomain';
import { createOrthography, listOrthographies, updateOrthography } from './catalog';
import { createPoint, listPoints } from './points';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import {
  deleteManuscript,
  getManuscript,
  listDeletedManuscripts,
  listManuscripts,
} from './manuscripts';
import { purgeManuscript } from './manuscriptPurge';
import { openConfiguredFixture as openProject } from '../../test/desktopConfiguredFixture';
import {
  DESKTOP_JYT_FORMAT_VERSION,
  videoExchangeReviewKey,
  assertExportTarget,
  exportDesktopJyt,
  exportDesktopJym,
  exportDesktopManuscriptJyt,
  exportDesktopVideoManuscript,
  importDesktopJyt,
  importDesktopJym,
} from './projectExchange';
import { readTextLanguageState, writeTextLanguageRanges } from './textLanguageWrite';
import { listSpeakers } from './speakers';
import { getAnalysisRoot, writeAnalysisRoot, getUnit, readStoredUnit } from './units';
import { assertZipBounded } from './zipBounds';
import { assetBytesHash } from './projectAssetFiles';
import { saveDailyProjectBackup, listDailyBackupDays, restoreDailyBackup } from './dailyBackup';
import { markerOf, targetOf, videoProxyPrefix } from './videoProxyFiles';

const roots: string[] = [];
const T = '2026-10-27T00:00:00.000Z';

function folder(): string {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-desktop-exchange-'));
  roots.push(root);
  return root;
}

afterEach(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots.length = 0;
});

function projectBytes(dir: string): Buffer {
  return readFileSync(join(dir, 'project.sqlite'));
}

/** Byte compare without Vitest's per-byte diff. A full project.sqlite diff costs ~1s and blew the 5s default under the quality job. */
function expectSameBytes(actual: Buffer, expected: Buffer): void {
  expect([actual.length, actual.equals(expected)]).toEqual([expected.length, true]);
}

function wav(dir: string, name: string, body: string): { relpath: string; sha256: string } {
  const bytes = Buffer.from(body);
  writeFileSync(join(dir, name), bytes);
  return { relpath: name, sha256: createHash('sha256').update(bytes).digest('hex') };
}

function seedVideoSpeakers(
  db: ReturnType<typeof openProject>['db'],
  layerId: string,
  unitId: string,
) {
  db.prepare(
    `INSERT INTO speakers (id,name,pseudonym,address,notes_json,gender,birth_year,dialect,accent,code,code_key,consent_status,access_rights,created_at,updated_at)
    VALUES ('private-id','private-name','private-alias','private-address','{"und":"private-note"}','private-gender',1987,'private-dialect','private-accent','private-code','PRIVATE-CODE','granted','confidential',?,?)`,
  ).run(T, T);
  db.exec(`INSERT INTO speakers (id,code,code_key,name,consent_status,created_at,updated_at)
    VALUES ('private-lock','private-b','PRIVATE-B','private-lane','granted','${T}','${T}'), ('private-unused','private-c','PRIVATE-C','private-unused',NULL,'${T}','${T}')`);
  db.prepare("UPDATE units SET speaker_id='private-id' WHERE id=?").run(unitId);
  db.prepare("INSERT INTO unit_recipients VALUES(?,'private-lock')").run(unitId);
  db.prepare(
    "INSERT INTO layer_lane_locks VALUES (?, 'private-id', 0), (?, 'private-lock', 1)",
  ).run(layerId, layerId);
  const profile = createDefinition(db, {
    targetType: 'speaker',
    name: { und: 'private-field' },
    fieldType: 'select',
    options: [{ label: { und: 'private-option' } }],
  });
  setFieldValue(db, {
    definitionId: profile.id,
    targetType: 'speaker',
    targetId: 'private-id',
    value: profile.options[0]!.id,
    expectedRevision: profile.revision,
  });
  const ref = createDefinition(db, {
    targetType: 'unit',
    name: { und: 'private-link' },
    fieldType: 'ref',
    targetTypes: ['speaker'],
    cardinality: 'one',
  });
  setFieldValue(db, {
    definitionId: ref.id,
    targetType: 'unit',
    targetId: unitId,
    value: { targetType: 'speaker', targetId: 'private-id' },
    expectedRevision: ref.revision,
  });
  const safe = createDefinition(db, {
    targetType: 'unit',
    name: { und: 'shared-link' },
    fieldType: 'ref',
    targetTypes: ['speaker', 'unit'],
    cardinality: 'one',
  });
  setFieldValue(db, {
    definitionId: safe.id,
    targetType: 'unit',
    targetId: unitId,
    value: { targetType: 'unit', targetId: unitId },
    expectedRevision: safe.revision,
  });
  const person = { targetType: 'speaker', targetId: 'private-id' };
  db.prepare('UPDATE languages SET custom_fields_json=?').run(
    JSON.stringify({ owner: [person], keep: 'shared-language' }),
  );
  const text = 'Annotation without media';
  const graph = {
    payloadVersion: 1,
    id: 'g',
    text,
    nodes: [
      {
        id: 'n',
        type: 'token',
        label: text,
        domain: {
          form: { default: text },
          index: 0,
          createdAt: T,
          updatedAt: T,
          provenance: { actorType: 'human', method: 'manual', createdAt: T },
        },
        customFields: { owner: person, keep: 'shared-node' },
      },
    ],
    relations: [],
  };
  db.prepare('UPDATE units SET analysis_graph_json=?,graph_fingerprint=? WHERE id=?').run(
    JSON.stringify(graph),
    analysisGraphFingerprint(graph),
    unitId,
  );
}

describe('desktop JYT exchange', () => {
  it('round-trips ids and text, and keeps a deleted manuscript in the full package', () => {
    const sourceDir = folder();
    const source = openProject(sourceDir);
    source.db
      .prepare(
        'INSERT INTO media (id, relpath, sha256, filename, duration, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run('media-1', 'a.wav', 'aa', 'a.wav', 3, T);
    const selected = source.manuscripts.create({ title: { und: '选中' }, mediaId: 'media-1' });
    const other = source.manuscripts.create({ title: { und: '另一份' }, mediaId: 'media-1' });
    const removed = source.manuscripts.create({ title: { und: '已删除' }, mediaId: 'media-1' });
    const selectedLayer = source.layers.create({
      manuscriptId: selected.id,
      key: 'tx',
      name: { zh: '转写' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const otherLayer = source.layers.create({
      manuscriptId: other.id,
      key: 'tx',
      name: { zh: '转写' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const removedLayer = source.layers.create({
      manuscriptId: removed.id,
      key: 'tx',
      name: { zh: '转写' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const selectedUnit = source.units.create({
      layerId: selectedLayer.id,
      startMs: 0,
      endMs: 1,
      text: 'selected sentence',
    });
    const otherUnit = source.units.create({
      layerId: otherLayer.id,
      startMs: 0,
      endMs: 1,
      text: 'other sentence',
    });
    const removedUnit = source.units.create({
      layerId: removedLayer.id,
      startMs: 0,
      endMs: 1,
      text: 'deleted sentence',
    });
    const removedManuscript = deleteManuscript(source.db, removed.id);
    const packed = exportDesktopJyt(source.db);
    const files = unzipSync(packed);
    expect(Object.keys(files).sort()).toEqual([
      'META-INF/manifest.json',
      'data/project.json',
      'mimetype',
    ]);
    expect(strFromU8(files.mimetype!).trim()).toBe('application/vnd.jieyu.jyt');
    const manifest = JSON.parse(strFromU8(files['META-INF/manifest.json']!)) as {
      formatVersion: number;
      media: string;
    };
    expect(manifest.formatVersion).toBe(DESKTOP_JYT_FORMAT_VERSION);
    expect(manifest.media).toBe('excluded');
    expect(strFromU8(files['data/project.json']!)).toContain('deleted sentence');
    const before = projectBytes(sourceDir);
    source.close();

    const destDir = folder();
    importDesktopJyt(destDir, packed);
    expectSameBytes(projectBytes(sourceDir), before);
    const dest = openProject(destDir);
    expect(
      listManuscripts(dest.db)
        .map((row) => row.id)
        .sort(),
    ).toEqual([selected.id, other.id].sort());
    expect(listDeletedManuscripts(dest.db)).toEqual([removedManuscript]);
    expect(getManuscript(dest.db, selected.id)).toEqual(selected);
    expect(getUnit(dest.db, selectedUnit.id)).toEqual(selectedUnit);
    expect(getUnit(dest.db, otherUnit.id)).toEqual(otherUnit);
    expect(readStoredUnit(dest.db, removedUnit.id)).toEqual(removedUnit);
    dest.close();
  });

  it('keeps a pending source alignment and range-review flags through a full package', () => {
    const sourceDir = folder();
    const source = openProject(sourceDir);
    source.db
      .prepare(
        'INSERT INTO media (id, relpath, sha256, filename, duration, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run('media-1', 'a.wav', 'aa', 'a.wav', 3, T);
    const manuscript = source.manuscripts.create({ title: { und: '待对齐' }, mediaId: 'media-1' });
    const layer = source.layers.create({
      manuscriptId: manuscript.id,
      key: 'tx',
      name: { zh: '转写' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const flagged = source.units.create({
      layerId: layer.id,
      startMs: 0,
      endMs: 1,
      text: 'flagged',
    });
    const plain = source.units.create({ layerId: layer.id, startMs: 1, endMs: 2, text: 'plain' });
    source.db
      .prepare('UPDATE units SET source_range_review_required = 1 WHERE id = ?')
      .run(flagged.id);
    source.db
      .prepare(
        `INSERT INTO manuscript_source_alignments (id, manuscript_id, original_asset_id, offset_ms, revision, created_at, updated_at)
         VALUES ('align-1', ?, NULL, -600000, 3, ?, ?)`,
      )
      .run(manuscript.id, T, T);
    const packed = exportDesktopJyt(source.db);
    source.close();

    const destDir = folder();
    importDesktopJyt(destDir, packed);
    const dest = openProject(destDir);
    expect(dest.db.prepare('SELECT * FROM manuscript_source_alignments').all()).toEqual([
      {
        id: 'align-1',
        manuscript_id: manuscript.id,
        original_asset_id: null,
        offset_ms: -600000,
        revision: 3,
        created_at: T,
        updated_at: T,
      },
    ]);
    const flags = dest.db
      .prepare('SELECT id, source_range_review_required AS flag FROM units ORDER BY id')
      .all() as { id: string; flag: number }[];
    expect(Object.fromEntries(flags.map((row) => [row.id, row.flag]))).toEqual({
      [flagged.id]: 1,
      [plain.id]: 0,
    });
    dest.close();
  });

  it('exports only the selected live manuscript', () => {
    const sourceDir = folder();
    const source = openProject(sourceDir);
    source.db
      .prepare(
        'INSERT INTO media (id, relpath, sha256, filename, duration, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run('media-1', 'a.wav', 'aa', 'a.wav', 3, T);
    const selected = source.manuscripts.create({ title: { und: '选中' }, mediaId: 'media-1' });
    const other = source.manuscripts.create({ title: { und: '另一份' }, mediaId: 'media-1' });
    const removed = source.manuscripts.create({ title: { und: '已删除' }, mediaId: 'media-1' });
    for (const manuscript of [selected, other, removed]) {
      const layer = source.layers.create({
        manuscriptId: manuscript.id,
        key: 'tx',
        name: { zh: '转写' },
        tierType: 'time-aligned',
        contentType: 'transcription',
      });
      source.units.create({
        layerId: layer.id,
        startMs: 0,
        endMs: 1,
        text: `${manuscript.id} sentence`,
      });
    }
    deleteManuscript(source.db, removed.id);
    const packed = exportDesktopManuscriptJyt(source.db, [selected.id]);
    const data = JSON.parse(strFromU8(unzipSync(packed)['data/project.json']!)) as {
      tables: { manuscripts: Array<{ id: string }> };
    };
    const json = JSON.stringify(data);
    expect(data.tables.manuscripts.map((row) => row.id)).toEqual([selected.id]);
    expect(json).toContain(`${selected.id} sentence`);
    expect(json).not.toContain(`${other.id} sentence`);
    expect(json).not.toContain(`${removed.id} sentence`);
    expect(json).not.toContain(other.id);
    expect(json).not.toContain(removed.id);
    expect(() => exportDesktopManuscriptJyt(source.db, [])).toThrow(
      'manuscript export needs a selection',
    );
    expect(() => exportDesktopManuscriptJyt(source.db, [removed.id])).toThrow(
      'manuscript is deleted',
    );
    expect(() => exportDesktopManuscriptJyt(source.db, ['missing'])).toThrow(
      'manuscript is missing',
    );
    source.close();

    const destDir = folder();
    importDesktopJyt(destDir, packed);
    const dest = openProject(destDir);
    expect(listManuscripts(dest.db).map((row) => row.id)).toEqual([selected.id]);
    expect(listDeletedManuscripts(dest.db)).toEqual([]);
    dest.close();
  });

  it.each(['jyt', 'video'])(
    'resolves graph and default references after %s installation',
    (mode) => {
      const dir = folder();
      const source = openProject(dir);
      try {
        const { db } = source;
        const video = wav(dir, 'clip.mp4', 'clip');
        db.prepare(
          'INSERT INTO media (id,relpath,sha256,filename,duration,created_at) VALUES (?,?,?,?,3,?)',
        ).run('clip', video.relpath, video.sha256, video.relpath, T);
        const manuscript = source.manuscripts.create({
          title: { und: 'Selected' },
          mediaId: 'clip',
        });
        const layer = source.layers.create({
          manuscriptId: manuscript.id,
          key: 'tx',
          name: { und: 'Text' },
          tierType: 'time-aligned',
          contentType: 'transcription',
        });
        const unit = source.units.create({
          layerId: layer.id,
          text: 'ka ta',
          startMs: 0,
          endMs: 100,
        });
        const language = readTextLanguageState(db, unit.id).defaultId;
        const ids = new Map<string, string>();
        for (const name of ['node', 'relation', 'default', 'unused-default', 'unused']) {
          ids.set(
            name,
            createOrthography(db, {
              languageId: language,
              name: { und: name },
              scriptTag: 'Latn',
              sourceType: 'user-custom',
            }).id,
          );
        }
        const ref = (name: string) => ({ targetType: 'orthography', targetId: ids.get(name)! });
        const node = createDefinition(db, {
          name: { und: 'node' },
          targetType: 'analysis-node',
          fieldType: 'ref',
          targetTypes: ['orthography'],
          cardinality: 'one',
          defaultValue: ref('default'),
        });
        const relation = createDefinition(db, {
          name: { und: 'link' },
          targetType: 'analysis-relation',
          fieldType: 'ref',
          targetTypes: ['orthography'],
          cardinality: 'many',
        });
        const unused = createDefinition(db, {
          name: { und: 'unused' },
          targetType: 'manuscript',
          fieldType: 'ref',
          targetTypes: ['orthography'],
          cardinality: 'many',
          defaultValue: [ref('unused-default')],
        });
        const root = writeAnalysisRoot(db, {
          unitId: unit.id,
          expectedAnalysisGeneration: 0,
          graph: {
            payloadVersion: 1,
            id: 'graph',
            text: unit.text,
            nodes: ['ka', 'ta'].map((id, index) => ({
              id,
              type: 'token',
              label: id,
              domain: {
                form: { default: id },
                index,
                createdAt: T,
                updatedAt: T,
                provenance: { actorType: 'human', method: 'manual', createdAt: T },
              },
              ...(index === 0 ? { customFields: { [node.id]: ref('node') } } : {}),
            })),
            relations: [
              {
                id: 'link',
                type: 'next',
                sourceId: 'ka',
                targetId: 'ta',
                customFields: { [relation.id]: [ref('relation')] },
              },
            ],
          },
        });
        const archive =
          mode === 'video'
            ? exportDesktopVideoManuscript(db, dir, manuscript.id, 'annotations')
            : exportDesktopManuscriptJyt(db, [manuscript.id]);
        const dest = folder();
        importDesktopJyt(dest, archive);
        const reopened = openProject(dest);
        try {
          expect(getAnalysisRoot(reopened.db, unit.id)).toEqual(root);
          const schemes = listOrthographies(reopened.db, language);
          expect(schemes.map((scheme) => scheme.name.und).sort()).toEqual([
            'default',
            'node',
            'relation',
            ...(mode === 'video' ? [] : ['unused-default']),
          ]);
          for (const scheme of schemes) {
            expect(scheme.references).toContain('schemeReference');
            expect(() =>
              updateOrthography(reopened.db, {
                id: scheme.id,
                scriptTag: scheme.scriptTag,
                expectedRevision: scheme.revision!,
                remove: true,
              }),
            ).toThrow('scheme in use or stale');
          }
          const definitions = listDefinitions(reopened.db);
          expect(definitions.find((field) => field.id === node.id)?.defaultValue).toEqual(
            ref('default'),
          );
          expect(definitions.find((field) => field.id === relation.id)).toBeDefined();
          expect(definitions.find((field) => field.id === unused.id)?.defaultValue).toEqual(
            mode === 'video' ? undefined : [ref('unused-default')],
          );
        } finally {
          reopened.close();
        }
      } finally {
        source.close();
      }
    },
  );

  it('keeps only the single manuscript catalog and restores full backups without trimming it', () => {
    const sourceDir = folder();
    const source = openProject(sourceDir);
    try {
      const createVideo = (id: string) => {
        const file = wav(sourceDir, id + '.mp4', id);
        source.db
          .prepare(
            'INSERT INTO media (id,relpath,sha256,filename,duration,created_at) VALUES (?,?,?,?,3,?)',
          )
          .run(id, file.relpath, file.sha256, file.relpath, T);
        return source.manuscripts.create({ title: { und: id }, mediaId: id });
      };
      const selected = createVideo('selected-video');
      const other = createVideo('other-video');
      source.db.exec(`
        INSERT INTO languages(id,name_json,source_type,created_at,updated_at,iso6393) VALUES
          ('parent','{"und":"Parent"}','user-custom','t','t','eng'),
          ('child','{"und":"Child"}','user-custom','t','t','eng'),
          ('other','{"und":"Other"}','user-custom','t','t','eng');
        UPDATE languages SET parent_id='parent' WHERE id IN ('child','other');
        INSERT INTO orthographies(id,language_id,name_json,created_at,updated_at) VALUES
          ('used','child','{"und":"Used"}','t','t'),('unused','child','{"und":"Unused"}','t','t');
        INSERT INTO project_languages(project_id,role,language_id,orthography_id,sort_order)
          SELECT id,'object','parent',NULL,1 FROM project
          UNION ALL SELECT id,'object','child','used',2 FROM project
          UNION ALL SELECT id,'object','other',NULL,3 FROM project;
        INSERT INTO language_distribution_places(id,language_id,sort_order,latitude,longitude) VALUES
          ('child-place','child',0,0,0),('other-place','other',0,20,30);
        INSERT INTO language_observations(id,language_id,kind,year,is_preferred,literacy_rate) VALUES
          ('parent-observation','parent','literacy',1,1,0),
          ('child-observation','child','literacy',9999,0,100),
          ('other-observation','other','literacy',2000,1,50);
      `);
      const assetLanguage = source.db.prepare(
        'INSERT INTO fieldwork_asset_languages(asset_id,language_id) VALUES (?,?)',
      );
      assetLanguage.run(selected.assetId, 'child');
      assetLanguage.run(other.assetId, 'other');
      source.db
        .prepare('UPDATE project_assets SET sharing_allowed=1 WHERE id=?')
        .run(selected.assetId);
      for (const [archive, install] of [
        [exportDesktopManuscriptJyt(source.db, [selected.id]), importDesktopJyt],
        [
          exportDesktopVideoManuscript(source.db, sourceDir, selected.id, 'annotations'),
          importDesktopJyt,
        ],
        [
          exportDesktopVideoManuscript(source.db, sourceDir, selected.id, 'original'),
          importDesktopJym,
        ],
      ] as const) {
        const dest = folder();
        install(dest, archive);
        const reopened = openProject(dest);
        try {
          expect(
            reopened.db
              .prepare("SELECT id,parent_id FROM languages WHERE iso6393='eng' ORDER BY id")
              .all(),
          ).toEqual([
            { id: 'child', parent_id: 'parent' },
            { id: 'parent', parent_id: null },
          ]);
          expect(reopened.db.prepare('SELECT id FROM orthographies').all()).toEqual([
            { id: 'used' },
          ]);
          expect(
            reopened.db
              .prepare('SELECT id,latitude,longitude FROM language_distribution_places')
              .all(),
          ).toEqual([{ id: 'child-place', latitude: 0, longitude: 0 }]);
          expect(
            reopened.db
              .prepare('SELECT id,year,literacy_rate FROM language_observations ORDER BY year')
              .all(),
          ).toEqual([
            { id: 'parent-observation', year: 1, literacy_rate: 0 },
            { id: 'child-observation', year: 9999, literacy_rate: 100 },
          ]);
          expect(
            reopened.db.prepare('SELECT asset_id,language_id FROM fieldwork_asset_languages').all(),
          ).toEqual([{ asset_id: selected.assetId, language_id: 'child' }]);
        } finally {
          reopened.close();
        }
      }
      const backup = folder();
      importDesktopJym(backup, exportDesktopJym(source.db, sourceDir, 'backup'));
      const restored = openProject(backup);
      try {
        for (const [table, count] of [
          ['language_distribution_places', 2],
          ['language_observations', 3],
          ['fieldwork_asset_languages', 2],
        ] as const) {
          expect(restored.db.prepare('SELECT count(*) AS count FROM ' + table).get()).toEqual({
            count,
          });
        }
      } finally {
        restored.close();
      }

      const entries = unzipSync(exportDesktopJyt(source.db));
      const payload = JSON.parse(strFromU8(entries['data/project.json']!));
      const original = payload.tables.language_observations[0];
      for (const [patch, error] of [
        [{ year: '2000' }, 'must be numbers'],
        [{ literacy_rate: '50' }, 'must be numbers'],
        [{ year: 0 }, 'CHECK constraint failed'],
        [{ year: 10000 }, 'CHECK constraint failed'],
        [{ year: 1.5 }, 'CHECK constraint failed'],
        [{ literacy_rate: -1 }, 'CHECK constraint failed'],
        [{ literacy_rate: 101 }, 'CHECK constraint failed'],
      ] as const) {
        payload.tables.language_observations[0] = { ...original, ...patch };
        entries['data/project.json'] = strToU8(JSON.stringify(payload));
        const dest = folder();
        expect(() => importDesktopJyt(dest, zipSync(entries))).toThrow(error);
        expect(existsSync(join(dest, 'project.sqlite'))).toBe(false);
      }
    } finally {
      source.close();
    }
  }, 15_000);

  it('exports points and links that still name a selected unit', () => {
    const sourceDir = folder();
    const source = openProject(sourceDir);
    source.db
      .prepare(
        'INSERT INTO media (id, relpath, sha256, filename, duration, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run('media-1', 'a.wav', 'aa', 'a.wav', 3, T);
    const selected = source.manuscripts.create({ title: { und: '选中' }, mediaId: 'media-1' });
    const other = source.manuscripts.create({ title: { und: '另一份' }, mediaId: 'media-1' });
    const selectedLayer = source.layers.create({
      manuscriptId: selected.id,
      key: 'tx',
      name: { zh: '转写' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const otherLayer = source.layers.create({
      manuscriptId: other.id,
      key: 'tx',
      name: { zh: '转写' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const selectedPointLayer = source.layers.create({
      manuscriptId: selected.id,
      key: 'pt',
      name: { zh: '点' },
      tierType: 'time-aligned',
      contentType: 'point',
    });
    const otherPointLayer = source.layers.create({
      manuscriptId: other.id,
      key: 'pt',
      name: { zh: '点' },
      tierType: 'time-aligned',
      contentType: 'point',
    });
    const selectedUnit = source.units.create({
      layerId: selectedLayer.id,
      startMs: 0,
      endMs: 1000,
      text: '选中',
    });
    const otherUnit = source.units.create({
      layerId: otherLayer.id,
      startMs: 0,
      endMs: 1000,
      text: '另一份',
    });
    const insertPoint = source.db.prepare(
      'INSERT INTO points (id, layer_id, time_ms, label, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    );
    insertPoint.run('point-selected', selectedPointLayer.id, 100, '点', T, T);
    insertPoint.run('point-other', otherPointLayer.id, 200, '点', T, T);
    const insertLink = source.db.prepare(
      `INSERT INTO unit_span_maps (operation_id, kind, old_id, new_id, created_at)
       VALUES (?, 'split', ?, ?, ?)`,
    );
    insertLink.run('op-new', 'gone-old', selectedUnit.id, T);
    insertLink.run('op-old', selectedUnit.id, 'gone-new', T);
    insertLink.run('op-other', 'gone-old', otherUnit.id, T);
    insertLink.run('op-detached', 'gone-a', 'gone-b', T);
    const packed = exportDesktopManuscriptJyt(source.db, [selected.id]);
    const data = JSON.parse(strFromU8(unzipSync(packed)['data/project.json']!)) as {
      tables: {
        points: Array<{ id: string }>;
        unit_span_maps: Array<{ operation_id: string }>;
      };
    };
    expect(data.tables.points.map((row) => row.id).sort()).toEqual(['point-selected']);
    expect(data.tables.unit_span_maps.map((row) => row.operation_id).sort()).toEqual([
      'op-new',
      'op-old',
    ]);
    expect(source.db.prepare('SELECT id FROM points ORDER BY id').all()).toEqual([
      { id: 'point-other' },
      { id: 'point-selected' },
    ]);
    expect(
      source.db.prepare('SELECT operation_id FROM unit_span_maps ORDER BY operation_id').all(),
    ).toEqual([
      { operation_id: 'op-detached' },
      { operation_id: 'op-new' },
      { operation_id: 'op-old' },
      { operation_id: 'op-other' },
    ]);
    source.close();
  });

  it('leaves the source and an existing destination unchanged when import fails', () => {
    const sourceDir = folder();
    const source = openProject(sourceDir);
    source.db
      .prepare(
        'INSERT INTO media (id, relpath, sha256, filename, duration, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run('media-1', 'a.wav', 'aa', 'a.wav', 3, T);
    const manuscript = source.manuscripts.create({ title: { und: '文稿' }, mediaId: 'media-1' });
    const layer = source.layers.create({
      manuscriptId: manuscript.id,
      key: 'tx',
      name: { zh: '转写' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    source.units.create({ layerId: layer.id, startMs: 0, endMs: 1, text: 'sentence' });
    const packed = exportDesktopJyt(source.db);
    source.close();
    const before = projectBytes(sourceDir);

    const emptyDest = folder();
    expect(() => importDesktopJyt(emptyDest, new Uint8Array([1, 2, 3]))).toThrow(
      'desktop package is unreadable',
    );
    expectSameBytes(projectBytes(sourceDir), before);
    expect(() => projectBytes(emptyDest)).toThrow();

    const occupied = folder();
    const existing = openProject(occupied);
    existing.close();
    const occupiedBytes = projectBytes(occupied);
    expect(() => importDesktopJyt(occupied, packed)).toThrow('import destination is not empty');
    expectSameBytes(projectBytes(occupied), occupiedBytes);
    expectSameBytes(projectBytes(sourceDir), before);

    const files = unzipSync(packed);
    const data = JSON.parse(strFromU8(files['data/project.json']!)) as {
      userVersion: number;
      tables: { layers: unknown[] };
    };
    const previous = unzipSync(packed);
    const key = 'META-INF/manifest.json';
    const oldManifest = JSON.parse(strFromU8(previous[key]!));
    previous[key] = strToU8(JSON.stringify({ ...oldManifest, formatVersion: 2 }));
    expect(() => importDesktopJyt(folder(), zipSync(previous))).toThrow(
      'desktop package version is unsupported',
    );
    data.userVersion = 48;
    files['data/project.json'] = strToU8(JSON.stringify(data));
    const stale = zipSync(files);
    const staleDest = folder();
    expect(() => importDesktopJyt(staleDest, stale)).toThrow(
      'desktop package version is unsupported',
    );
    expect(() => projectBytes(staleDest)).toThrow();
    expectSameBytes(projectBytes(sourceDir), before);

    const broken = unzipSync(packed);
    const body = JSON.parse(strFromU8(broken['data/project.json']!)) as {
      tables: { layers: unknown[] };
    };
    body.tables.layers = [];
    broken['data/project.json'] = strToU8(JSON.stringify(body));
    const brokenDest = folder();
    expect(() => importDesktopJyt(brokenDest, zipSync(broken))).toThrow();
    expect(() => projectBytes(brokenDest)).toThrow();
    expectSameBytes(projectBytes(sourceDir), before);
  });

  it('packs recording bytes in a JYM and refuses a bad hash or a path outside the folder', () => {
    const sourceDir = folder();
    const source = openProject(sourceDir);
    const liveAudio = wav(sourceDir, 'live.wav', 'live-bytes');
    const goneAudio = wav(sourceDir, 'gone.wav', 'gone-bytes');
    source.db
      .prepare(
        'INSERT INTO media (id, relpath, sha256, filename, duration, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run('media-live', liveAudio.relpath, liveAudio.sha256, 'live.wav', 3, T);
    source.db
      .prepare(
        'INSERT INTO media (id, relpath, sha256, filename, duration, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run('media-gone', goneAudio.relpath, goneAudio.sha256, 'gone.wav', 3, T);
    const live = source.manuscripts.create({ title: { und: '活' }, mediaId: 'media-live' });
    const gone = source.manuscripts.create({ title: { und: '删' }, mediaId: 'media-gone' });
    const removed = deleteManuscript(source.db, gone.id);
    const packed = exportDesktopJym(source.db, sourceDir);
    const files = unzipSync(packed);
    expect(strFromU8(files.mimetype!).trim()).toBe('application/vnd.jieyu.jym');
    expect(Buffer.from(files['media/media-live']!)).toEqual(Buffer.from('live-bytes'));
    expect(Buffer.from(files['media/media-gone']!)).toEqual(Buffer.from('gone-bytes'));
    source.close();
    const before = projectBytes(sourceDir);

    const destDir = folder();
    importDesktopJym(destDir, packed);
    expect(readFileSync(join(destDir, 'live.wav'))).toEqual(Buffer.from('live-bytes'));
    expect(readFileSync(join(destDir, 'gone.wav'))).toEqual(Buffer.from('gone-bytes'));
    const dest = openProject(destDir);
    expect(getManuscript(dest.db, live.id)?.deletedAt).toBeNull();
    expect(listDeletedManuscripts(dest.db)).toEqual([removed]);
    dest.close();
    expectSameBytes(projectBytes(sourceDir), before);

    const emptyDest = folder();
    expect(() => importDesktopJyt(emptyDest, packed)).toThrow('desktop package is unreadable');
    expect(() => projectBytes(emptyDest)).toThrow();

    const tampered = unzipSync(packed);
    const goneBytes = tampered['media/media-gone']!;
    goneBytes[0] = goneBytes[0] === 0 ? 1 : 0;
    const badDest = folder();
    expect(() => importDesktopJym(badDest, zipSync(tampered))).toThrow('media hash does not match');
    expect(() => projectBytes(badDest)).toThrow();
    expect(existsSync(join(badDest, 'live.wav'))).toBe(false);
    expect(existsSync(join(badDest, 'gone.wav'))).toBe(false);
    expectSameBytes(projectBytes(sourceDir), before);

    const escaped = unzipSync(packed);
    const body = JSON.parse(strFromU8(escaped['data/project.json']!)) as {
      tables: { media: Array<{ id: string; relpath: string }> };
    };
    const goneRow = body.tables.media.find((row) => row.id === 'media-gone');
    if (!goneRow) throw new Error('missing media row');
    goneRow.relpath = '../escaped.wav';
    escaped['data/project.json'] = strToU8(JSON.stringify(body));
    const root = folder();
    const nested = join(root, 'dest');
    mkdirSync(nested);
    expect(() => importDesktopJym(nested, zipSync(escaped))).toThrow(
      'media path escapes the project folder',
    );
    expect(existsSync(join(root, 'escaped.wav'))).toBe(false);
    expect(() => projectBytes(nested)).toThrow();
    expectSameBytes(projectBytes(sourceDir), before);

    const missingDir = folder();
    const missing = openProject(missingDir);
    missing.db
      .prepare(
        'INSERT INTO media (id, relpath, sha256, filename, duration, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run('media-live', 'absent.wav', liveAudio.sha256, 'absent.wav', 3, T);
    expect(() => exportDesktopJym(missing.db, missingDir)).toThrow('media file is missing');
    missing.close();
  });

  it('shares video annotations with anonymous speakers and intact language evidence, preserving full backups', () => {
    const dir = folder();
    const source = openProject(dir);
    try {
      const original = wav(dir, 'source.mp4', 'original bytes');
      source.db
        .prepare(
          'INSERT INTO media (id, relpath, sha256, filename, duration, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run('video-original', original.relpath, original.sha256, 'source.mp4', 3, T);
      const annotated = (title: string, mediaId: string | null) => {
        const manuscript = source.manuscripts.create({
          title: { und: title },
          mediaId,
        });
        const layer = source.layers.create({
          manuscriptId: manuscript.id,
          key: 'tx',
          name: { und: 'Transcript' },
          tierType: 'time-aligned',
          contentType: 'transcription',
        });
        const unit = source.units.create({
          layerId: layer.id,
          startMs: 100,
          endMs: 250,
          text: 'Annotation without media',
        });
        const { basis, defaultId } = readTextLanguageState(source.db, unit.id);
        writeTextLanguageRanges(source.db, basis.baseTextId, layer.id, [
          {
            id: title + '-confirmed',
            start: 0,
            end: 2,
            state: 'confirmed',
            languageId: defaultId,
            reason: null,
            evidence: [],
          },
          {
            id: title + '-pending',
            start: 2,
            end: 3,
            state: 'pending',
            languageId: null,
            reason: 'boundary',
            evidence: [
              {
                id: title + '-evidence',
                languageId: defaultId,
                sourceRangeId: title + '-previous',
                wasExplicit: true,
                sourceBody: title,
                sourceStartUtf16: 0,
                sourceEndUtf16: 2,
              },
            ],
          },
        ]);
        return { manuscript, unit, layer };
      };
      const { manuscript, unit, layer } = annotated('Protected', 'video-original');
      seedVideoSpeakers(source.db, layer.id, unit.id);
      const languageId = readTextLanguageState(source.db, unit.id).defaultId;
      const link = createDefinition(source.db, {
        targetType: 'language',
        name: { und: 'language-link' },
        fieldType: 'ref',
        targetTypes: ['speaker', 'unit'],
        cardinality: 'one',
        defaultValue: { targetType: 'speaker', targetId: 'private-id' },
      });
      const safeValue = { targetType: 'unit', targetId: unit.id };
      setFieldValue(source.db, {
        definitionId: link.id,
        targetType: 'language',
        targetId: languageId,
        value: safeValue,
        expectedRevision: link.revision,
      });
      const originalPeople = listSpeakers(source.db);
      const packageIds = new Set<string>();
      annotated('Unselected', null);
      const expected = readTextLanguageState(source.db, unit.id);
      expect(expected.ranges.map((range) => range.state)).toEqual(['confirmed', 'pending']);
      expect(expected.ranges[1]?.evidence).toHaveLength(1);
      const checkVideoShare = (packed: Uint8Array, restored: string) => {
        const payload = strFromU8(unzipSync(packed)['data/project.json']!);
        expect(payload).not.toContain('Unselected');
        expect(payload).not.toContain('private-');
        expect(payload).toContain('shared-link');
        expect(payload).toContain('shared-language');
        expect(payload).toContain('shared-node');
        const reopened = openProject(restored);
        try {
          expect(readTextLanguageState(reopened.db, unit.id)).toEqual(expected);
          expect(getUnit(reopened.db, unit.id)?.recipientIds).toEqual([
            listSpeakers(reopened.db)[1]!.id,
          ]);
          const stored = reopened.db
            .prepare('SELECT analysis_graph_json,graph_fingerprint FROM units WHERE id=?')
            .get(unit.id) as { analysis_graph_json: string; graph_fingerprint: string };
          expect(analysisGraphFingerprint(JSON.parse(stored.analysis_graph_json))).toBe(
            stored.graph_fingerprint,
          );
          expect(readFieldValue(reopened.db, link.id, 'language', languageId)).toEqual(safeValue);
          expect(
            reopened.db
              .prepare('SELECT default_value_json FROM custom_field_definitions WHERE id=?')
              .get(link.id),
          ).toEqual({ default_value_json: null });
          const people = listSpeakers(reopened.db);
          expect(people.map((p) => p.name)).toEqual(['P001', 'P002']);
          for (const person of people) {
            expect(packageIds.has(person.id)).toBe(false);
            packageIds.add(person.id);
            expect(person).toMatchObject({
              pseudonym: null,
              address: null,
              notes: null,
              birthYear: null,
              gender: null,
              catalogLanguages: null,
              dialect: null,
              accent: null,
              projectRoles: null,
              consentStatus: null,
              accessRights: null,
            });
            expect(Object.values(person.revisions).every((n) => n === 0)).toBe(true);
          }
          const lanes = reopened.db
            .prepare('SELECT speaker_id FROM layer_lane_locks ORDER BY lane_index')
            .all();
          expect(lanes).toEqual(people.map((p) => ({ speaker_id: p.id })));
          expect(getUnit(reopened.db, unit.id)?.speakerId).toBe(people[0]!.id);
          expect(reopened.db.pragma('foreign_key_check')).toEqual([]);
        } finally {
          reopened.close();
        }
      };
      source.db
        .prepare('INSERT INTO conversations(id,title,created_at,updated_at) VALUES (?,?,?,?)')
        .run('private-chat', 'Unrelated private conversation', T, T);
      source.db
        .prepare(
          "INSERT INTO messages(id,conversation_id,role,body,created_at,updated_at) VALUES (?,?,'user',?,?,?)",
        )
        .run('private-message', 'private-chat', 'Nonselected private text', T, T);
      const prefix = videoProxyPrefix(manuscript.id, 'video-original', original.sha256);
      mkdirSync(join(dir, 'media'), { recursive: true });
      const bytes = Buffer.from('checked copy');
      const digest = assetBytesHash(bytes);
      const copy = targetOf({ prefix }, digest);
      const marker = markerOf({ prefix });
      writeFileSync(join(dir, copy), bytes);
      writeFileSync(join(dir, prefix + '.json'), JSON.stringify({ digest, duration: 3 }));
      writeFileSync(join(dir, marker), digest);

      const backupDir = folder();
      const daily = { db: source.db, folder: dir, backupDir, now: new Date(2026, 11, 18) };
      source.db
        .prepare("INSERT INTO asset_sensitivity VALUES(?,'consent')")
        .run(manuscript.assetId);
      source.db
        .prepare("INSERT INTO speaker_consent_evidence VALUES('private-lock',?,?,100,200)")
        .run(manuscript.assetId, original.sha256);
      expect(() => source.db.exec('DELETE FROM asset_sensitivity')).toThrow('evidence in use');
      expect(() => source.db.exec("UPDATE asset_sensitivity SET category='identity'")).toThrow(
        'evidence in use',
      );
      const savedPath = saveDailyProjectBackup(daily);
      const previous = readFileSync(savedPath);
      const notes = source.db.prepare("UPDATE speakers SET notes_json=? WHERE id='private-lock'");
      notes.run('{"und":45}');
      expect(() => saveDailyProjectBackup(daily)).toThrow('speaker notes are invalid');
      expectSameBytes(readFileSync(savedPath), previous);
      notes.run(null);
      const entries = unzipSync(previous);
      const body = JSON.parse(strFromU8(entries['data/project.json']!));
      for (const patch of [{ code: 123, code_key: 123 }, { name: 456 }, { birth_year: '2000' }]) {
        const invalid = JSON.parse(strFromU8(entries['data/project.json']!));
        Object.assign(invalid.tables.speakers[0], patch);
        const changed = zipSync({
          ...entries,
          'data/project.json': strToU8(JSON.stringify(invalid)),
        });
        expect(() => importDesktopJym(folder(), changed)).toThrow(
          /invalid person field type|invalid birth year/,
        );
      }
      body.tables.asset_sensitivity = [];
      entries['data/project.json'] = strToU8(JSON.stringify(body));
      expect(() => importDesktopJym(folder(), zipSync(entries))).toThrow(
        'invalid participant relationships',
      );
      const originalBytes = readFileSync(join(dir, original.relpath));
      writeFileSync(join(dir, original.relpath), 'damaged');
      expect(() => exportDesktopJym(source.db, dir, 'backup')).toThrow('missing proof original');
      expect(() => saveDailyProjectBackup(daily)).toThrow('missing proof original');
      expectSameBytes(readFileSync(savedPath), previous);
      expect(listDailyBackupDays(backupDir)).toEqual(['2026-12-18']);
      const destination = folder();
      restoreDailyBackup({ backupDir, day: '2026-12-18', destination });
      const recovered = openProject(destination);
      try {
        expect(
          recovered.db
            .prepare('SELECT speaker_id,start_ms,end_ms FROM speaker_consent_evidence')
            .get(),
        ).toEqual({ speaker_id: 'private-lock', start_ms: 100, end_ms: 200 });
        expectSameBytes(readFileSync(join(destination, original.relpath)), originalBytes);
      } finally {
        recovered.close();
      }
      writeFileSync(join(dir, original.relpath), originalBytes);
      source.db.exec('DELETE FROM speaker_consent_evidence; DELETE FROM asset_sensitivity');
      source.db
        .prepare(
          "INSERT INTO project_assets(id,media_id,display_name,created_at,updated_at) VALUES('alias','video-original','Alias',?,?)",
        )
        .run(T, T);
      source.db.exec("INSERT INTO asset_sensitivity VALUES('alias','identity')");
      expect(() =>
        exportDesktopVideoManuscript(source.db, dir, manuscript.id, 'annotations'),
      ).toThrow('restricted original');
      source.db.exec("DELETE FROM project_assets WHERE id='alias'");
      for (const store of ['attachment_files', 'project_source_files'] as const) {
        const attachment = store === 'attachment_files';
        const name =
          (attachment ? 'attachments/objects/' : 'sources/') +
          original.sha256 +
          (attachment ? '' : '.mp4');
        const file = readFileSync(join(dir, original.relpath));
        mkdirSync(join(dir, attachment ? 'attachments/objects' : 'sources'), { recursive: true });
        writeFileSync(join(dir, name), file);
        if (attachment)
          source.db
            .prepare(
              "INSERT INTO attachment_files VALUES ('protected',?,?,?,'other','video/mp4','ready',?)",
            )
            .run(original.sha256, name, file.length, T);
        else
          source.db
            .prepare(
              "INSERT INTO project_source_files VALUES ('protected',?,'mp4',?,?,'video/mp4','ready',?)",
            )
            .run(original.sha256, name, file.length, T);
        source.db
          .prepare(
            'INSERT INTO project_assets(id,' +
              (attachment ? 'file_id' : 'source_file_id') +
              ",display_name,created_at,updated_at) VALUES('alias','protected','Alias',?,?)",
          )
          .run(T, T);
        source.db.exec("INSERT INTO asset_sensitivity VALUES('alias','identity')");
        for (const mode of ['annotations', 'original', 'proxy'] as const)
          expect(() => exportDesktopVideoManuscript(source.db, dir, manuscript.id, mode)).toThrow(
            'restricted original',
          );
        source.db.exec(
          "DELETE FROM project_assets WHERE id='alias'; DELETE FROM " +
            store +
            " WHERE id='protected'",
        );
      }
      const healthy = unzipSync(exportDesktopJym(source.db, dir, 'backup'));
      expect(Object.keys(healthy).some((name) => name.startsWith('video-proxies/'))).toBe(false);
      source.db
        .prepare('UPDATE project_assets SET sharing_allowed=1 WHERE id=?')
        .run(manuscript.assetId);
      const consent = source.db.prepare(
        "UPDATE speakers SET consent_status=? WHERE id='private-lock'",
      );
      for (const status of [null, 'withdrawn', 'refused']) {
        consent.run(status);
        for (const mode of ['original', 'proxy', 'annotations'] as const)
          expect(() => exportDesktopVideoManuscript(source.db, dir, manuscript.id, mode)).toThrow(
            'video sharing is not authorized',
          );
        expect(readStoredUnit(source.db, unit.id)?.recipientIds).toEqual(['private-lock']);
      }
      consent.run('granted');
      const reviewed = videoExchangeReviewKey(source.db, manuscript.id);
      source.db.exec(
        "UPDATE speakers SET profile_revision=profile_revision+2 WHERE id='private-lock'",
      );
      expect(videoExchangeReviewKey(source.db, manuscript.id)).not.toBe(reviewed);
      source.db.exec(
        "UPDATE speakers SET profile_revision=profile_revision-2 WHERE id='private-lock'",
      );
      const originalPackage = exportDesktopVideoManuscript(
        source.db,
        dir,
        manuscript.id,
        'original',
      );
      const originalDest = folder();
      importDesktopJym(originalDest, originalPackage);
      checkVideoShare(originalPackage, originalDest);
      const originalEntries = unzipSync(originalPackage);
      expect(Buffer.from(originalEntries['media/video-original']!)).toEqual(
        Buffer.from('original bytes'),
      );
      expect(Object.keys(originalEntries).some((name) => name.startsWith('video-proxies/'))).toBe(
        false,
      );
      source.db
        .prepare('UPDATE project_assets SET sharing_allowed=0 WHERE id=?')
        .run(manuscript.assetId);
      const scheme = createOrthography(source.db, {
        languageId,
        name: { und: 'Video' },
        scriptTag: 'Latn',
        sourceType: 'user-custom',
      });
      source.db
        .prepare('INSERT INTO fieldwork_asset_languages VALUES (?,?,?)')
        .run(manuscript.assetId, languageId, scheme.id);
      writeFileSync(join(dir, original.relpath), 'RIFF0000WAVE damaged');
      expect(() => exportDesktopJym(source.db, dir)).toThrow('media hash does not match');

      expect(() => exportDesktopVideoManuscript(source.db, dir, manuscript.id, 'proxy')).toThrow(
        'video sharing is not authorized',
      );
      source.db
        .prepare('UPDATE project_assets SET sharing_allowed=1 WHERE id=?')
        .run(manuscript.assetId);
      const shared = exportDesktopVideoManuscript(source.db, dir, manuscript.id, 'proxy');
      const sharedCopy = folder();
      importDesktopJym(sharedCopy, shared);
      checkVideoShare(shared, sharedCopy);
      expect(readFileSync(join(sharedCopy, copy)).equals(bytes)).toBe(true);
      expect(existsSync(join(sharedCopy, original.relpath))).toBe(false);
      source.db
        .prepare('UPDATE project_assets SET sharing_allowed=0 WHERE id=?')
        .run(manuscript.assetId);
      expect(() => exportDesktopVideoManuscript(source.db, dir, manuscript.id, 'proxy')).toThrow(
        'video sharing is not authorized',
      );

      const annotationPackage = exportDesktopVideoManuscript(
        source.db,
        dir,
        manuscript.id,
        'annotations',
      );
      expect(Object.keys(unzipSync(annotationPackage)).sort()).toEqual([
        'META-INF/manifest.json',
        'data/project.json',
        'mimetype',
      ]);
      expect(strFromU8(unzipSync(annotationPackage)['data/project.json']!)).not.toContain(
        'Nonselected private text',
      );
      const annotationDest = folder();
      importDesktopJyt(annotationDest, annotationPackage);
      checkVideoShare(annotationPackage, annotationDest);
      const annotationProject = openProject(annotationDest);
      try {
        expect(getUnit(annotationProject.db, unit.id)).toMatchObject({
          text: 'Annotation without media',
          startMs: 100,
          endMs: 250,
        });
      } finally {
        annotationProject.close();
      }

      expect(() => assertExportTarget(dir, join(dir, copy))).toThrow(
        'export target is the open project',
      );
      const backup = exportDesktopJym(source.db, dir, 'backup');
      const restored = folder();
      importDesktopJym(restored, backup);
      expect(readFileSync(join(restored, copy)).equals(bytes)).toBe(true);
      expect(readFileSync(join(restored, marker), 'utf8')).toBe(digest);
      expect(JSON.parse(readFileSync(join(restored, prefix + '.json'), 'utf8'))).toMatchObject({
        originalProblem: 'damaged',
      });
      expect(existsSync(join(restored, original.relpath))).toBe(false);
      const restoredProject = openProject(restored);
      try {
        expect(
          restoredProject.db
            .prepare('SELECT orthography_id FROM fieldwork_asset_languages WHERE asset_id=?')
            .get(manuscript.assetId),
        ).toEqual({ orthography_id: scheme.id });
        expect(listSpeakers(source.db)).toEqual(originalPeople);
        expect(listSpeakers(restoredProject.db)).toEqual(originalPeople);
        for (const db of [source.db, restoredProject.db]) {
          expect(readStoredUnit(db, unit.id)?.recipientIds).toEqual(['private-lock']);
        }
        expect(
          restoredProject.db
            .prepare('SELECT default_value_json FROM custom_field_definitions WHERE id=?')
            .get(link.id),
        ).toEqual({
          default_value_json: JSON.stringify({ targetType: 'speaker', targetId: 'private-id' }),
        });
        expect(
          restoredProject.db
            .prepare('SELECT * FROM custom_field_values ORDER BY definition_id')
            .all(),
        ).toEqual(
          source.db.prepare('SELECT * FROM custom_field_values ORDER BY definition_id').all(),
        );
        expect(getManuscript(restoredProject.db, manuscript.id)?.mediaId).toBe(manuscript.mediaId);
        expect(
          restoredProject.db.prepare('SELECT sha256 FROM media WHERE id=?').get(manuscript.mediaId),
        ).toEqual({ sha256: original.sha256 });
      } finally {
        restoredProject.close();
      }

      const tampered = unzipSync(backup);
      const entry = 'video-proxies/' + copy.slice('media/'.length);
      tampered[entry] = strToU8('changed');
      const refused = folder();
      expect(() => importDesktopJym(refused, zipSync(tampered))).toThrow(
        'video proxy hash does not match',
      );
      expect(existsSync(join(refused, 'project.sqlite'))).toBe(false);
      writeFileSync(join(dir, copy), 'changed');
      expect(() => exportDesktopJym(source.db, dir, 'backup')).toThrow('media hash does not match');
    } finally {
      source.close();
    }
  }, 15_000);

  it('packs attachment bytes in a JYM and leaves them out of a JYT', () => {
    const sourceDir = folder();
    const source = openProject(sourceDir);
    const body = Buffer.from('attachment-bytes');
    const digest = createHash('sha256').update(body).digest('hex');
    const relpath = `attachments/objects/${digest}`;
    mkdirSync(join(sourceDir, 'attachments', 'objects'), { recursive: true });
    writeFileSync(join(sourceDir, relpath), body);
    source.db
      .prepare(
        `INSERT INTO attachment_files
           (id, sha256, relpath, byte_size, kind, mime_type, state, created_at)
         VALUES (?, ?, ?, ?, 'document', 'text/plain', 'ready', ?)`,
      )
      .run('file-1', digest, relpath, body.length, T);
    const jym = exportDesktopJym(source.db, sourceDir);
    const jyt = exportDesktopJyt(source.db);
    expect(Buffer.from(unzipSync(jym)[relpath]!)).toEqual(body);
    expect(unzipSync(jyt)[relpath]).toBeUndefined();
    source.close();
    const before = projectBytes(sourceDir);

    const jytDest = folder();
    importDesktopJyt(jytDest, jyt);
    expect(existsSync(join(jytDest, relpath))).toBe(false);
    const jytProject = openProject(jytDest);
    expect(
      jytProject.db.prepare('SELECT sha256 FROM attachment_files WHERE id = ?').get('file-1'),
    ).toEqual({ sha256: digest });
    jytProject.close();

    const destDir = folder();
    importDesktopJym(destDir, jym);
    expect(readFileSync(join(destDir, relpath))).toEqual(body);
    const dest = openProject(destDir);
    expect(
      dest.db.prepare('SELECT sha256, state FROM attachment_files WHERE id = ?').get('file-1'),
    ).toEqual({ sha256: digest, state: 'ready' });
    dest.close();
    expectSameBytes(projectBytes(sourceDir), before);

    const tampered = unzipSync(jym);
    const packedBytes = tampered[relpath]!;
    packedBytes[0] = packedBytes[0] === 0 ? 1 : 0;
    const badDest = folder();
    expect(() => importDesktopJym(badDest, zipSync(tampered))).toThrow(
      'attachment hash does not match',
    );
    expect(() => projectBytes(badDest)).toThrow();
    expect(existsSync(join(badDest, 'attachments', 'objects', digest))).toBe(false);
    expectSameBytes(projectBytes(sourceDir), before);

    const missingDir = folder();
    const missing = openProject(missingDir);
    missing.db
      .prepare(
        `INSERT INTO attachment_files
           (id, sha256, relpath, byte_size, kind, mime_type, state, created_at)
         VALUES (?, ?, ?, ?, 'document', 'text/plain', 'ready', ?)`,
      )
      .run('file-1', digest, relpath, body.length, T);
    expect(() => exportDesktopJym(missing.db, missingDir)).toThrow('attachment file is missing');
    missing.close();
    expectSameBytes(projectBytes(sourceDir), before);
  });

  it('clears an expired reminder on import and still keeps the manuscript deleted', () => {
    const sourceDir = folder();
    const source = openProject(sourceDir);
    source.db
      .prepare(
        'INSERT INTO media (id, relpath, sha256, filename, duration, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run('media-1', 'a.wav', 'aa', 'a.wav', 3, T);
    const manuscript = source.manuscripts.create({ title: { und: '过期' }, mediaId: 'media-1' });
    const layer = source.layers.create({
      manuscriptId: manuscript.id,
      key: 'tx',
      name: { zh: '转写' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const unit = source.units.create({
      layerId: layer.id,
      startMs: 0,
      endMs: 1,
      text: 'kept sentence',
    });
    deleteManuscript(source.db, manuscript.id);
    const shownAt = '2020-01-01T00:00:00.000Z';
    const retainUntil = '2020-01-02T00:00:00.000Z';
    source.db
      .prepare('UPDATE manuscripts SET reminder_shown_at = ?, retain_until = ? WHERE id = ?')
      .run(shownAt, retainUntil, manuscript.id);
    source.db
      .prepare(
        'UPDATE media SET deleted_at = ?, retain_until = ?, reminder_shown_at = ? WHERE id = ?',
      )
      .run(shownAt, retainUntil, shownAt, 'media-1');
    const packed = exportDesktopJyt(source.db);
    expect(strFromU8(unzipSync(packed)['data/project.json']!)).toContain(shownAt);
    source.close();

    const destDir = folder();
    importDesktopJyt(destDir, packed);
    const dest = openProject(destDir);
    const restored = getManuscript(dest.db, manuscript.id);
    expect(restored?.deletedAt).not.toBeNull();
    expect(restored?.reminderShownAt).toBeNull();
    expect(restored?.retainUntil).toBe(retainUntil);
    const media = dest.db
      .prepare(
        'SELECT deleted_at AS deletedAt, retain_until AS retainUntil, reminder_shown_at AS reminderShownAt FROM media WHERE id = ?',
      )
      .get('media-1') as {
      deletedAt: string | null;
      retainUntil: string | null;
      reminderShownAt: string | null;
    };
    expect(media.deletedAt).toBe(shownAt);
    expect(media.retainUntil).toBe(retainUntil);
    expect(media.reminderShownAt).toBeNull();
    expect(readStoredUnit(dest.db, unit.id)?.text).toBe('kept sentence');
    expect(() => purgeManuscript(dest.db, manuscript.id)).toThrow('reminder has not been shown');
    expect(readStoredUnit(dest.db, unit.id)?.text).toBe('kept sentence');
    dest.close();
  });

  it('refuses a nonempty restore destination that has no project database', () => {
    const root = folder();
    const source = join(root, 'source');
    mkdirSync(source);
    const project = openProject(source);
    const bytes = exportDesktopJyt(project.db);
    project.close();
    const dest = join(root, 'dest');
    mkdirSync(dest);
    writeFileSync(join(dest, 'existing.txt'), 'keep');
    expect(() => importDesktopJyt(dest, bytes)).toThrow('import destination is not empty');
    expect(readFileSync(join(dest, 'existing.txt'), 'utf8')).toBe('keep');
  });

  it('rejects a second transcription row for the same unit in a JYT', () => {
    const source = folder();
    const dest = folder();
    const project = openProject(source);
    project.db
      .prepare(
        'INSERT INTO media(id,relpath,sha256,filename,duration,created_at) VALUES(?,?,?,?,?,?)',
      )
      .run('m', 'a.wav', 'a', 'a.wav', 1, T);
    const manuscript = project.manuscripts.create({ title: { und: 'm' }, mediaId: 'm' });
    const layer = project.layers.create({
      manuscriptId: manuscript.id,
      key: 'tx',
      name: { und: 'tx' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    project.units.create({ layerId: layer.id, startMs: 0, endMs: 1, text: 'first' });
    const files = unzipSync(exportDesktopJyt(project.db));
    project.close();
    const payload = JSON.parse(strFromU8(files['data/project.json']!)) as {
      tables: { unit_texts: Record<string, unknown>[] };
    };
    const first = payload.tables.unit_texts[0];
    if (first === undefined) throw new Error('unit text missing');
    payload.tables.unit_texts.push({ ...first, id: 'duplicate-role', body: 'second' });
    files['data/project.json'] = strToU8(JSON.stringify(payload));
    expect(() => importDesktopJyt(dest, zipSync(files))).toThrow('unit text role is duplicated');
  });

  it('rejects a zip whose central size bypasses the local-header bound', () => {
    const bytes = zipSync({ huge: new Uint8Array(64 * 1024 * 1024 + 1) });
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).setUint32(22, 0, true);
    expect(unzipSync(bytes).huge!.length).toBeGreaterThan(64 * 1024 * 1024);
    expect(() => assertZipBounded(bytes)).toThrow('desktop package is unreadable');
  });
});

it.each(['jyt', 'jym'] as const)(
  '1b7 %s preserves nullable time, structural order, multiline text, and retained points after reopen',
  (format) => {
    const sourceDir = folder(),
      source = openProject(sourceDir);
    const media = source.media.create({
      ...wav(sourceDir, 'retained.wav', 'RIFF1b7'),
      duration: 4,
    });
    const manuscript = source.manuscripts.create({
      title: { und: '1b7 roundtrip' },
      mediaId: media.id,
    });
    const layer = source.layers.create({
      manuscriptId: manuscript.id,
      key: 'tx',
      name: { und: 'Text' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const first = source.units.create({
      layerId: layer.id,
      startMs: 0,
      endMs: 1000,
      text: 'timed',
    });
    const middle = source.units.create({
      layerId: layer.id,
      startMs: null,
      endMs: null,
      text: 'line one\nline two',
    });
    const last = source.units.create({
      layerId: layer.id,
      startMs: 2000,
      endMs: 3000,
      text: 'last',
    });
    source.db
      .prepare('UPDATE units SET sort_order = sort_order + 1000001 WHERE layer_id = ?')
      .run(layer.id);
    const expected = source.units.list(layer.id);
    expect(expected.map((row) => row.id)).toEqual([first.id, middle.id, last.id]);
    const pointLayer = source.layers.create({
      manuscriptId: manuscript.id,
      key: 'points',
      name: { und: 'Points' },
      tierType: 'time-aligned',
      contentType: 'point',
    });
    const point = createPoint(source.db, {
      layerId: pointLayer.id,
      timeMs: 2500,
      label: 'retained',
    });
    const reference = createDefinition(source.db, {
      targetType: 'unit',
      name: { und: 'Pointer' },
      fieldType: 'ref',
      targetTypes: ['unit'],
      cardinality: 'one',
    });
    setFieldValue(source.db, {
      definitionId: reference.id,
      targetType: 'unit',
      targetId: last.id,
      value: { targetType: 'unit', targetId: middle.id },
      expectedRevision: reference.revision,
    });
    const packed =
      format === 'jyt' ? exportDesktopJyt(source.db) : exportDesktopJym(source.db, sourceDir);
    source.close();
    const destination = folder();
    if (format === 'jyt') importDesktopJyt(destination, packed);
    else importDesktopJym(destination, packed);
    let target = openProject(destination);
    expect(target.units.list(layer.id)).toEqual(expected);
    target.close();
    target = openProject(destination);
    expect(target.units.list(layer.id)).toEqual(expected);
    expect(getManuscript(target.db, manuscript.id)).toMatchObject({ mediaId: media.id });
    expect(listPoints(target.db, { layerId: pointLayer.id })).toEqual([point]);
    expect(readFieldValue(target.db, reference.id, 'unit', last.id)).toEqual({
      targetType: 'unit',
      targetId: middle.id,
    });
    target.close();
  },
);

it('rejects an omitted empty table through the package importer and removes the failed destination file', () => {
  const project = openProject(folder());
  const files = unzipSync(exportDesktopJyt(project.db));
  project.close();
  const body = JSON.parse(strFromU8(files['data/project.json']!)) as {
    tables: Record<string, unknown>;
  };
  delete body.tables.layer_links;
  files['data/project.json'] = strToU8(JSON.stringify(body));
  const dest = folder();
  expect(() => importDesktopJyt(dest, zipSync(files))).toThrow('table set is incomplete');
  expect(existsSync(join(dest, 'project.sqlite'))).toBe(false);
});
