// Copied as a Vitest test into fresh git archives by check-fieldwork-formats.sh.
import Database from 'better-sqlite3';
import {
  checkDesktopFormatFreeze,
  parseDesktopFormatFreezeRecord,
  DESKTOP_FORMAT_FREEZE_RECORD_PATH,
} from '../../src/db/desktop/formatFreeze';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { openConfiguredFixture } from '../../src/test/desktopConfiguredFixture';
import { openProject } from '../../src/db/desktop/openProject';
import {
  DESKTOP_PROJECT_SCHEMA_SQL,
  DESKTOP_PROJECT_USER_VERSION as version,
} from '../../src/db/desktop/schema';
import {
  exportDesktopManuscriptJyt,
  exportDesktopJym,
  importDesktopJyt,
  importDesktopJym,
  isCurrentDesktopBackup,
} from '../../src/db/desktop/projectExchange';
import {
  saveDailyProjectBackup,
  listDailyBackupDays,
  restoreDailyBackup,
} from '../../src/db/desktop/dailyBackup';
import { readStoredUnit } from '../../src/db/desktop/units';

const root = process.env.JIEYU_MATRIX!;
const rev = process.env.JIEYU_REVISION!;
// Audio and video stopped accepting an orthography within format 53.
const mediaScheme = version >= 53 ? null : 'scheme';
// One role now keeps only the most specific language on a path.
const ancestorRole =
  version >= 53 ? '' : " UNION ALL SELECT id,'object','parent',NULL,1 FROM project";
const dir = (label: string) => join(root, label);
const fresh = () => mkdtempSync(dir('restore-'));
const day = '2026-12-21';
const digest = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
const paths = (label: string) => ({
  jyt: dir(label + '.jyt'),
  exchange: dir(label + '.jym'),
  backup: dir(label + '-backup.jym'),
  daily: join(dir(label + '-daily'), 'format-' + Number.parseInt(label), day + '.jym'),
});
const expected: Record<string, string> = {
  '56': 'd21b56d704f4c954fe02ff554d0f23c0e7c24c6460b05a9d8524e7185d93ff66',
  '55': 'd76686031c4957a0e354b0ac6365778067933f9fdcee86a1ffee417bdff27f2b',
  '54b': '5da65d0538d5ffa33d11591204fb54c3091dfe742e85cc7703d22f38f0ed9862',
  '54': '940236387c2df96ba85af5bc0bbcb63070a6b83a25c02a99b0c4d21d893f3e27',
  '53': 'af43968bbd67a81db4e183af1eb676f75cb3cbbb1c5dfcfbfc08bda56751294e',
  '52': 'a9094be1f2c9291500f44f60231ce3c4a72577cafdd2e6cc20a78a741c08b407',
  '49': 'e3a067ab4179b592a9b875e6c75bbc7ce34e7df8cdeaf9b06692c9c5bc86b175',
  '50a': '6b72cd04c499bc1c68dc86dd3d098788ce7c920f51442b2a96b73cfbea352898',
  '50': 'dfc9015c4111106db1bf9bb2e8ee3b10798ef09022e4011a7ed3aceceaa1a21a',
  '51a': '76977280d1669f788a00b58e2871fd35c58c0d9b4c1a9c24493f341626a4b977',
  '51': 'f5fa9ffeb08fe6529ad0595a9709794e1ddbb9f35d5549feb3554c63e601cd9f',
};
function build() {
  const folder = dir(rev);
  mkdirSync(folder);
  const p = openConfiguredFixture(folder);
  try {
    const { db } = p;
    const add = (id: string) => {
      const filename = id + '.mp4';
      writeFileSync(join(folder, filename), id);
      db.prepare(
        "INSERT INTO media(id,relpath,sha256,filename,duration,created_at) VALUES (?,?,?,?,3,'t')",
      ).run(id, filename, digest(id), filename);
      return p.manuscripts.create({ title: { und: id }, mediaId: id });
    };
    const main = add('selected');
    add('other');
    const layer = p.layers.create({
      manuscriptId: main.id,
      key: 'tx',
      name: { und: 'TX' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const unit = p.units.create({ layerId: layer.id, startMs: 0, endMs: 1000, text: 'shared' });
    if (version >= 50) {
      db.exec(`INSERT INTO languages(id,name_json,source_type,created_at,updated_at,iso6393) VALUES
    ('parent','{"und":"Parent"}','user-custom','t','t','eng'),('child','{"und":"Child"}','user-custom','t','t','eng');
    UPDATE languages SET parent_id='parent' WHERE id='child';
    INSERT INTO orthographies(id,language_id,name_json,created_at,updated_at) VALUES ('scheme','child','{"und":"Scheme"}','t','t');
    INSERT INTO project_languages(project_id,role,language_id,orthography_id,sort_order)
    SELECT id,'object','child','scheme',2 FROM project${ancestorRole};
    INSERT INTO language_distribution_places(id,language_id,sort_order,latitude,longitude) VALUES ('place','child',0,0,0);
    INSERT INTO language_observations(id,language_id,kind,year,is_preferred,literacy_rate) VALUES ('obs','child','literacy',NULL,1,0);`);
      if (version >= 54 && rev !== '54b')
        db.exec(
          "INSERT INTO project_language_display SELECT id,'child','custom','Shown' FROM project",
        );
      if (rev !== '50a') db.exec("UPDATE languages SET variety_kind='dialect' WHERE id='child'");
      db.prepare(
        "INSERT INTO fieldwork_asset_languages(asset_id,language_id,orthography_id) VALUES (?,'child',?)",
      ).run(main.assetId, mediaScheme);
    }
    if (version >= 51) {
      db.exec(`INSERT INTO speakers(id,code,code_key,name,residence_years,school_years,created_at,updated_at)
    VALUES ('p','R','R','Example',1,12,'t','t');
    INSERT INTO person_languages(person_id,id,language_id,acquired_age) VALUES ('p','lang','child',5);`);
      db.prepare("UPDATE units SET speaker_id='p' WHERE id=?").run(unit.id);
    }
    writeFileSync(dir(rev + '.json'), JSON.stringify({ unit: unit.id, manuscript: main.id }));
  } finally {
    p.close();
  }
}
function verify(folder: string, label: string, selected = false) {
  const ids = JSON.parse(readFileSync(dir(label + '.json'), 'utf8'));
  const p = openProject(folder);
  try {
    const db = p.db;
    expect(db.pragma('user_version', { simple: true })).toBe(version);
    expect(db.pragma('application_id', { simple: true })).toBe(1247367242);
    expect(db.pragma('journal_mode', { simple: true })).toBe('delete');
    expect(db.pragma('foreign_key_check')).toEqual([]);
    const record = parseDesktopFormatFreezeRecord(
      JSON.parse(readFileSync(DESKTOP_FORMAT_FREEZE_RECORD_PATH, 'utf8')),
    );
    expect(checkDesktopFormatFreeze(record)).toEqual([]);
    expect(
      db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .all(),
    ).toEqual([...record.tables].sort().map((name) => ({ name })));
    if (rev === '50' || rev === '51' || version >= 52) {
      const columns = (
        db
          .prepare(
            "SELECT count(*) AS n FROM sqlite_master m JOIN pragma_table_xinfo(m.name) WHERE m.type='table' AND m.name NOT LIKE 'sqlite_%'",
          )
          .get() as { n: number }
      ).n;
      const count = (type: string) =>
        (
          db
            .prepare('SELECT count(*) AS n FROM sqlite_master WHERE type=? AND sql IS NOT NULL')
            .get(type) as { n: number }
        ).n;
      expect([record.tables.length, columns, count('index'), count('trigger')]).toEqual(
        rev === '50'
          ? [55, 555, 49, 57]
          : version >= 55
            ? [72, rev === '55' ? 659 : 658, 63, 78]
            : rev === '54b'
              ? [71, 655, 62, 78]
              : version >= 54
                ? [70, 647, 62, 72]
                : version >= 52
                  ? [69, 643, 61, 72]
                  : [69, 642, 60, 72],
      );
    }
    expect(db.prepare('SELECT id FROM manuscripts').all()).toHaveLength(selected ? 1 : 2);
    expect(db.prepare('SELECT id FROM manuscripts WHERE id=?').get(ids.manuscript)).toEqual({
      id: ids.manuscript,
    });
    expect(readStoredUnit(db, ids.unit)).toMatchObject({ id: ids.unit, text: 'shared' });
    if (version >= 50) {
      expect(
        db
          .prepare(
            "SELECT id,parent_id,iso6393 FROM languages WHERE id IN ('child','parent') ORDER BY id",
          )
          .all(),
      ).toEqual([
        { id: 'child', parent_id: 'parent', iso6393: 'eng' },
        { id: 'parent', parent_id: null, iso6393: 'eng' },
      ]);
      expect(db.prepare("SELECT language_id FROM orthographies WHERE id='scheme'").get()).toEqual({
        language_id: 'child',
      });
      if (rev !== '50a')
        expect(db.prepare("SELECT variety_kind FROM languages WHERE id='child'").get()).toEqual({
          variety_kind: 'dialect',
        });
      expect(
        db.prepare('SELECT latitude,longitude FROM language_distribution_places').all(),
      ).toEqual([{ latitude: 0, longitude: 0 }]);
      expect(db.prepare('SELECT year,literacy_rate FROM language_observations').all()).toEqual([
        { year: null, literacy_rate: 0 },
      ]);
      expect(
        db.prepare('SELECT language_id,orthography_id FROM fieldwork_asset_languages').all(),
      ).toEqual([{ language_id: 'child', orthography_id: mediaScheme }]);
    }
    if (version >= 54 && rev !== '54b')
      expect(
        db
          .prepare('SELECT language_id,display_mode,custom_value FROM project_language_display')
          .all(),
      ).toEqual([{ language_id: 'child', display_mode: 'custom', custom_value: 'Shown' }]);
    if (version >= 51) {
      expect(
        db
          .prepare(
            'SELECT residence_years,school_years,acquired_age FROM speakers s JOIN person_languages l ON s.id=l.person_id JOIN units u ON u.speaker_id=s.id',
          )
          .all(),
      ).toEqual([{ residence_years: 1, school_years: 12, acquired_age: 5 }]);
    }
  } finally {
    p.close();
  }
}
function roundtrip(label: string) {
  for (const [kind, path] of Object.entries(paths(label))) {
    const dest = fresh();
    const bytes = readFileSync(path);
    if (kind === 'daily') {
      const backupDir = dir(label + '-daily');
      expect(listDailyBackupDays(backupDir)).toEqual([day]);
      restoreDailyBackup({ backupDir, day, destination: dest });
    } else (kind === 'jyt' ? importDesktopJyt : importDesktopJym)(dest, bytes);
    verify(dest, label, kind === 'jyt');
    expect(readFileSync(path).equals(bytes)).toBe(true);
  }
}
function refuse(label: string) {
  const folder = dir(label);
  const file = join(folder, 'project.sqlite');
  const before = readFileSync(file);
  const entries = readdirSync(folder);
  expect(() => openProject(folder)).toThrow(/not a Jieyu project library/);
  expect(readFileSync(file).equals(before)).toBe(true);
  expect(readdirSync(folder)).toEqual(entries);
  if (label === '51a') return roundtrip(label);
  const backupDir = dir(label + '-daily');
  expect(listDailyBackupDays(backupDir)).toEqual([]);
  const destination = fresh();
  const original = readFileSync(paths(label).daily);
  expect(() => restoreDailyBackup({ backupDir, day, destination })).toThrow(
    label === '50a' ? /shape is unsupported/ : /backup file is missing/,
  );
  expect(readdirSync(destination)).toEqual([]);
  expect(readFileSync(paths(label).daily).equals(original)).toBe(true);
  for (const [kind, path] of Object.entries(paths(label))) {
    const bytes = readFileSync(path);
    const dest = fresh();
    expect(isCurrentDesktopBackup(bytes)).toBe(false);
    const install = kind === 'jyt' ? importDesktopJyt : importDesktopJym;
    expect(() => install(dest, bytes)).toThrow(
      label === '50a' ? /shape is unsupported/ : /version is unsupported/,
    );
    expect(readdirSync(dest)).toEqual([]);
    expect(readFileSync(path).equals(bytes)).toBe(true);
  }
}
it(
  'exports ' + rev + ' using its own database, exchange and daily backup implementations',
  () => {
    expect(digest(DESKTOP_PROJECT_SCHEMA_SQL)).toBe(expected[rev]);
    expect(version).toBe(Number.parseInt(rev));
    build();
    verify(dir(rev), rev);
    const p = openProject(dir(rev));
    const files = paths(rev);
    try {
      const id = JSON.parse(readFileSync(dir(rev + '.json'), 'utf8')).manuscript;
      writeFileSync(files.jyt, exportDesktopManuscriptJyt(p.db, [id]));
      writeFileSync(files.exchange, exportDesktopJym(p.db, dir(rev), 'exchange'));
      writeFileSync(files.backup, exportDesktopJym(p.db, dir(rev), 'backup'));
      const backupDir = dir(rev + '-daily');
      mkdirSync(backupDir);
      saveDailyProjectBackup({
        db: p.db,
        folder: dir(rev),
        backupDir,
        now: new Date(2026, 11, 21, 12),
      });
    } finally {
      p.close();
    }
    roundtrip(rev);
  },
  30000,
);
if (rev === '50' || rev === '51' || version >= 52) {
  for (const label of rev === '55'
    ? ['54', '54b']
    : version >= 52
      ? [String(version - 1)]
      : [String(version - 1), rev + 'a'])
    it('checks ' + label + ' on ' + rev, () => refuse(label), 30000);
  it.each(rev === '55' ? ['54', '54b'] : [String(version - 1)])(
    'rejects schema %s even with a current version header',
    (previous) => {
      const dest = fresh();
      const file = join(dest, 'project.sqlite');
      writeFileSync(file, readFileSync(join(dir(previous), 'project.sqlite')));
      const copy = new Database(file);
      try {
        copy.pragma('user_version=' + version);
      } finally {
        copy.close();
      }
      const bytes = readFileSync(file);
      expect(() => openProject(dest)).toThrow(/not a Jieyu project library/);
      expect(readFileSync(file).equals(bytes)).toBe(true);
      expect(readdirSync(dest)).toEqual(['project.sqlite']);
    },
  );
  it('rejects altered columns and broken ownership without installing a database', () => {
    for (const [kind, path] of Object.entries(paths(rev))) {
      const install = kind === 'jyt' ? importDesktopJyt : importDesktopJym;
      for (const key of [
        'unknown',
        'missing',
        'dangling',
        ...(version >= 53 ? ['oldLayerColumn', 'missingSource'] : []),
      ]) {
        const files = unzipSync(readFileSync(path));
        const data = JSON.parse(strFromU8(files['data/project.json']!));
        if (key === 'oldLayerColumn') data.tables.layers[0].access_rights = 'restricted';
        if (key === 'missingSource') delete data.tables.layers[0].conversion_source_json;
        if (key === 'unknown') data.tables.project[0].extra = 1;
        if (key === 'missing') delete data.tables.project[0].metadata_revision;
        if (key === 'dangling') data.tables.fieldwork_asset_languages[0].language_id = 'absent';
        files['data/project.json'] = strToU8(JSON.stringify(data));
        const dest = fresh();
        expect(() => install(dest, zipSync(files))).toThrow(
          key === 'dangling' ? /invalid project language references/ : /table shape is unsupported/,
        );
        expect(readdirSync(dest)).toEqual([]);
      }
    }
  });
}
