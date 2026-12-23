import Database from 'better-sqlite3';
import { saveDailyProjectBackup, restoreDailyBackup } from './dailyBackup';
import { expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { conversionFixture } from './historyCoverage.conversion';
import { tempFolder } from './historyCoverage.fixture';
import { participantMaterials } from './participantReadMaterials';
import { openProject } from './openProject';
import { assertProjectBusinessIntegrity } from './projectIntegrity';
import {
  isCurrentDesktopBackup,
  exportDesktopManuscriptJyt,
  exportDesktopJym,
  importDesktopJyt,
  importDesktopJym,
} from './projectExchange';

type Db = ReturnType<typeof openProject>['db'];
type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
function scenario() {
  const { f, commit, input, targetId, scheme, bridge } = conversionFixture();
  const a = input.inputLayerId,
    unit = f.a.unit.id;
  const person = (name: string) =>
    f.call<{ id: string }>('speakers.create', { name, operationId: 'add-' + name }).id;
  const speaker = person('speaker'),
    recipient = person('recipient');
  const second = f.call<{ id: string }>('units.create', {
    layerId: a,
    startMs: 1100,
    endMs: 1900,
    text: 'Another',
  }).id;
  f.db.prepare('UPDATE units SET speaker_id=? WHERE id=?').run(speaker, unit);
  f.db.prepare('INSERT INTO unit_recipients VALUES (?,?)').run(unit, recipient);
  f.db.prepare("UPDATE units SET audience='everyone' WHERE id=?").run(second);
  f.db
    .prepare(
      "INSERT INTO unit_text_language_ranges(id,text_id,layer_id,start_utf16,end_utf16,state,language_id) SELECT 'explicit',id,layer_id,0,1,'confirmed',? FROM unit_texts WHERE unit_id=?",
    )
    .run(input.targets[0]!.languageId, unit);
  const stats = (db: Db) => [speaker, recipient].map((id) => participantMaterials(db, id, []));
  const before = stats(f.db);
  expect(before).toMatchObject([
    { durationMs: 1000, materials: [{ spoken: 1, addressed: 0 }] },
    { durationMs: 0, materials: [{ spoken: 0, addressed: 1 }] },
  ]);
  const b = f.call<{ layerId: string }>('layers.convert', commit('first')).layerId;
  const target = scheme('Gamma');
  const rule = bridge('ʃ', 'sh', targetId, target);
  const field = f.call<{ id: string }>('customFields.createDefinition', {
    name: { und: 'Checked' },
    targetType: 'layer',
    fieldType: 'boolean',
    required: true,
  });
  const c = f.call<{ layerId: string }>(
    'layers.convert',
    commit('second', {
      ...input,
      inputLayerId: b,
      name: 'Third',
      targets: [{ ...input.targets[0]!, targetId: target }],
      fieldValues: { [field.id]: false },
    }),
  ).layerId;
  expect(stats(f.db)).toEqual(before);
  function read(db: Db) {
    return {
      hostTexts: db
        .prepare('SELECT id,unit_id,role,body FROM unit_texts WHERE layer_id=? ORDER BY id')
        .all(a),
      hostRanges: db
        .prepare('SELECT * FROM unit_text_language_ranges WHERE layer_id=? ORDER BY id')
        .all(a),
      hostBindings: db.prepare('SELECT * FROM layer_languages WHERE layer_id=?').all(a),
      units: db
        .prepare(
          'SELECT id,start_ms,end_ms,speaker_id,sort_order,audience FROM units WHERE layer_id=? ORDER BY sort_order',
        )
        .all(a),
      recipients: db.prepare('SELECT * FROM unit_recipients WHERE unit_id=?').all(unit),
      links: db.prepare('SELECT * FROM layer_links WHERE layer_id=?').all(c),
      source: db.prepare('SELECT conversion_source_json FROM layers WHERE id=?').get(c),
      bodies: db
        .prepare('SELECT id,unit_id,body FROM unit_texts WHERE layer_id=? ORDER BY id')
        .all(c),
      ranges: db.prepare('SELECT * FROM unit_text_language_ranges WHERE layer_id=?').all(c),
      members: db.prepare('SELECT * FROM layer_languages WHERE layer_id=?').all(c),
      fields: db
        .prepare("SELECT * FROM custom_field_values WHERE target_type='layer' AND target_id=?")
        .all(c),
    };
  }
  const expected = read(f.db);
  expect(expected).toMatchObject({
    units: [
      { id: unit, speaker_id: speaker },
      { id: second, audience: 'everyone' },
    ],
    recipients: [{ person_id: recipient }],
    links: [{ host_layer_id: a }],
    ranges: [{ end_utf16: 3 }],
    members: [{ orthography_id: target }],
    fields: [{ value_json: 'false' }],
  });
  expect(expected.bodies).toContainEqual(expect.objectContaining({ body: 'Ash', unit_id: unit }));
  const packages = () =>
    [
      [exportDesktopManuscriptJyt(f.db, [input.manuscriptId]), importDesktopJyt],
      [exportDesktopJym(f.db, f.folder), importDesktopJym],
      [exportDesktopJym(f.db, f.folder, 'backup'), importDesktopJym],
    ] as const;
  return { f, a, b, c, read, packages, expected, recipient, rule, before, stats };
}

it.each([false, true])(
  'restores shared identity from scoped JYT, JYM and backup after input purge=%s',
  (purged) => {
    const { f, b, rule, read, expected, packages, stats, before } = scenario();
    if (purged) {
      vi.useFakeTimers({ toFake: ['Date'] });
      f.call('layers.delete', { id: b, mode: 'soft' });
      vi.setSystemTime(new Date(Date.now() + 180 * 86400000));
      f.reopen();
      f.call('layers.delete', { id: b, mode: 'purge', operationId: 'purge-input' });
      f.db.prepare('DELETE FROM orthography_bridges WHERE id=?').run(rule);
      f.reopen();
    }
    const inputTexts = (db: Db) =>
      db.prepare('SELECT id,unit_id,role,body FROM unit_texts WHERE layer_id=? ORDER BY id').all(b);
    const expectedB = inputTexts(f.db);
    expect(expectedB).toHaveLength(purged ? 0 : 2);
    const original = readFileSync(join(f.folder, 'audio.wav'));
    for (const [bytes, install] of packages()) {
      const dir = tempFolder('conversion-roundtrip-');
      install(dir, bytes);
      const p = openProject(dir);
      try {
        assertProjectBusinessIntegrity(p.db);
        expect(read(p.db)).toEqual(expected);
        expect(inputTexts(p.db)).toEqual(expectedB);
        const stored = p.db.prepare('SELECT id FROM layers WHERE id=?').all(b);
        expect(stored).toHaveLength(purged ? 0 : 1);
        if (purged)
          expect(
            p.db.prepare('SELECT id FROM orthography_bridges WHERE id=?').get(rule),
          ).toBeUndefined();
        expect(stats(p.db)).toEqual(before);
        if (install === importDesktopJyt)
          expect(p.db.prepare('SELECT id FROM manuscripts').all()).toHaveLength(1);
        else expect(readFileSync(join(dir, 'audio.wav'))).toEqual(original);
      } finally {
        p.close();
      }
    }
    expect(read(f.db)).toEqual(expected);
    expect(readFileSync(join(f.folder, 'audio.wav'))).toEqual(original);
  },
);

// This exercises 13 invalid imports for each of three archive formats with SQLite and real filesystem cleanup.
it('rejects broken generated layer closures without leaving a project', () => {
  const { packages, c, a, b, recipient } = scenario();
  const mutations: ((t: Tables) => void)[] = [
    (t) => {
      t.layers = t.layers!.filter((l) => l.id !== a);
    },
    (t) => {
      t.layer_links = t.layer_links!.filter((l) => l.layer_id !== c);
    },
    (t) => {
      t.layer_links!.find((l) => l.layer_id === c)!.host_layer_id = b;
    },
    (t) => {
      t.speakers = t.speakers!.filter((l) => l.id !== recipient);
    },
    (t) => {
      t.layers!.find((l) => l.id === c)!.conversion_source_json = '{}';
    },
    (t) => {
      t.unit_texts!.push({ ...t.unit_texts!.find((l) => l.layer_id === c), id: 'duplicate' });
    },
    (t) => {
      t.unit_texts!.find((x) => x.layer_id === a)!.role = 'translation';
    },
    (t) => {
      t.unit_texts!.find((x) => x.layer_id === c)!.role = 'translation';
    },
    (t) => {
      t.unit_texts!.push({
        ...t.unit_texts!.find((x) => x.layer_id === c),
        id: 'second-role',
        role: 'translation',
      });
    },
    (t) => {
      t.layer_links!.push({
        ...t.layer_links!.find((x) => x.layer_id === c),
        id: 'nested',
        layer_id: a,
        host_layer_id: b,
      });
    },
    (t) => {
      t.orthography_bridges![0]!.rules_json = '{}';
    },
    (t) => {
      t.layer_languages = t.layer_languages!.filter((l) => l.layer_id !== c);
    },
  ];
  for (const [bytes, install] of packages()) {
    const files = unzipSync(bytes);
    const raw = strFromU8(files['data/project.json']!);
    const old = JSON.parse(strFromU8(files['META-INF/manifest.json']!));
    for (const mutate of [...mutations, null]) {
      const payload = JSON.parse(raw);
      if (mutate) mutate(payload.tables);
      else {
        payload.userVersion = 52;
        files['META-INF/manifest.json'] = strToU8(JSON.stringify({ ...old, userVersion: 52 }));
      }
      const folder = tempFolder('conversion-failure-');
      files['data/project.json'] = strToU8(JSON.stringify(payload));
      expect(() => install(folder, zipSync(files)), String(mutate)).toThrow();
      expect(readdirSync(folder)).toEqual([]);
    }
  }
}, 60_000);
it('blocks export while the only link to the actual unit host is missing', () => {
  const { f, c } = scenario();
  f.db.prepare('DELETE FROM layer_links WHERE layer_id=?').run(c);
  expect(() => exportDesktopManuscriptJyt(f.db, [f.a.scope.slice(11)])).toThrow('conversion host');
  expect(() => exportDesktopJym(f.db, f.folder)).toThrow('conversion host');
  expect(() => exportDesktopJym(f.db, f.folder, 'backup')).toThrow('conversion host');
});

it('prepares each repeated statement once and restores all daily backup text revisions', () => {
  const { f, read, expected } = scenario();
  const revisions = (db: Db) =>
    db.prepare('SELECT id,form_revision FROM unit_texts ORDER BY id').all();
  const before = revisions(f.db);
  const backupDir = tempFolder('conversion-daily-');
  const day = '2026-12-01';
  const file = saveDailyProjectBackup({
    db: f.db,
    folder: f.folder,
    backupDir,
    now: new Date(2026, 11, 1, 12),
  });
  f.reopen();
  expect(read(f.db)).toEqual(expected);
  const spy = vi.spyOn(Database.prototype, 'prepare');
  try {
    expect(isCurrentDesktopBackup(readFileSync(file))).toBe(true);
    for (const prefix of [
      'INSERT INTO units (',
      'INSERT INTO unit_texts (',
      'SELECT COUNT(*) AS n FROM unit_texts WHERE unit_id',
      'UPDATE unit_texts SET form_revision',
    ]) {
      expect(
        spy.mock.calls.filter(([sql]) => typeof sql === 'string' && sql.startsWith(prefix)),
        prefix,
      ).toHaveLength(1);
    }
  } finally {
    spy.mockRestore();
  }
  const destination = tempFolder('conversion-restored-');
  restoreDailyBackup({ backupDir, day, destination });
  const restored = openProject(destination);
  try {
    assertProjectBusinessIntegrity(restored.db);
    expect(read(restored.db)).toEqual(expected);
    expect(revisions(restored.db)).toEqual(before);
  } finally {
    restored.close();
  }
});
