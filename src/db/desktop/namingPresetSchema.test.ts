import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, expect, it } from 'vitest';
import { openConfiguredFixture } from '../../test/desktopConfiguredFixture';
import { openProject } from './openProject';
import { assertNamingIntegrity } from './namingPresetSchema';
import {
  exportDesktopJym,
  exportDesktopJyt,
  importDesktopJyt,
  importDesktopJym,
  isCurrentDesktopBackup,
} from './projectExchange';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-preset54-'));
  roots.push(root);
  const source = join(root, 'source');
  const p = openConfiguredFixture(source);
  p.db.exec(`
    INSERT INTO naming_presets VALUES('a','É','é','words',81,80,0,4,2);
    INSERT INTO naming_presets VALUES('b','Stories','stories','long',1000000000,999999999,1,8,1);
    INSERT INTO naming_prefixes VALUES('old','a',40),('words','a',80),('long','b',999999999);
  `);
  return { root, source, p, db: p.db };
}
type Tables = {
  naming_presets: Record<string, unknown>[];
  naming_prefixes: Record<string, unknown>[];
};
function change(bytes: Uint8Array, edit: (t: Tables) => void) {
  const files = unzipSync(bytes),
    key = 'data/project.json';
  const data = JSON.parse(strFromU8(files[key]!));
  edit(data.tables);
  files[key] = strToU8(JSON.stringify(data));
  return zipSync(files);
}
it('restores active and disabled presets and past prefixes only in independent backups', () => {
  const { root, source, p, db } = fixture();
  const rows = (d: typeof db) => ({
    naming_presets: d.prepare('SELECT * FROM naming_presets ORDER BY id').all(),
    naming_prefixes: d.prepare('SELECT * FROM naming_prefixes ORDER BY prefix').all(),
  });
  try {
    const expected = rows(db);
    const backup = exportDesktopJym(db, source, 'backup');
    expect(isCurrentDesktopBackup(backup)).toBe(true);
    for (const [name, data] of [
      ['backup', change(backup, (t) => t.naming_prefixes.reverse())],
      ['exchange', exportDesktopJym(db, source)],
      ['jyt', exportDesktopJyt(db)],
    ] as const) {
      const target = join(root, name);
      if (name === 'jyt') importDesktopJyt(target, data);
      else importDesktopJym(target, data);
      const restored = openProject(target);
      try {
        expect(rows(restored.db)).toEqual(
          name === 'backup' ? expected : { naming_presets: [], naming_prefixes: [] },
        );
      } finally {
        restored.close();
      }
      if (name === 'backup') continue;
      const injected = change(data, (t) => {
        t.naming_presets = expected.naming_presets as Record<string, unknown>[];
        t.naming_prefixes = expected.naming_prefixes as Record<string, unknown>[];
      });
      const rejected = target + '-injected';
      expect(() =>
        (name === 'jyt' ? importDesktopJyt : importDesktopJym)(rejected, injected),
      ).toThrow();
      expect(existsSync(rejected)).toBe(false);
    }
  } finally {
    p.close();
  }
});

it('rejects malformed preset tables before publishing the restore target', () => {
  const { root, source, p, db } = fixture();
  try {
    const backup = exportDesktopJym(db, source, 'backup');
    const changes: Record<string, (t: Tables) => void> = {
      missing: (t) => {
        Reflect.deleteProperty(t, 'naming_presets');
      },
      lower: (t) => {
        t.naming_presets[0]!.next_number = 40;
      },
      stale: (t) => {
        t.naming_prefixes.find((r) => r.prefix === 'words')!.used_high = 79;
      },
      lost: (t) => {
        t.naming_prefixes = t.naming_prefixes.filter((r) => r.prefix !== 'old');
      },
      forged: (t) => {
        t.naming_presets[0]!.next_number = 1000000000;
      },
      coercion: (t) => {
        t.naming_presets[0]!.revision = '4';
      },
      name: (t) => {
        t.naming_presets[0]!.name = 'E\u0301';
      },
      surrogate: (t) => {
        t.naming_presets[0]!.name = '\ud800';
        t.naming_presets[0]!.name_key = '\ud800';
      },
      key: (t) => {
        t.naming_presets[0]!.name_key = 'wrong';
      },
      prefix: (t) => {
        t.naming_prefixes[0]!.prefix = 'OLD';
      },
      stolen: (t) => {
        t.naming_presets[1]!.prefix = 'old';
      },
      owner: (t) => {
        t.naming_prefixes[0]!.preset_id = 'unknown';
      },
    };
    for (const [label, edit] of Object.entries(changes)) {
      const bytes = change(backup, edit);
      const target = join(root, label);
      expect(isCurrentDesktopBackup(bytes), label).toBe(false);
      expect(() => importDesktopJym(target, bytes), label).toThrow();
      expect(existsSync(target), label).toBe(false);
    }
  } finally {
    p.close();
  }
});
it('guards the floors and ownership against REPLACE, transfer, deletion and stale writes', () => {
  const { p, db } = fixture();
  try {
    for (const sql of [
      "REPLACE INTO naming_presets VALUES('a','Reset','reset','a',1,0,1,1,0)",
      "UPDATE OR REPLACE naming_presets SET prefix='long',revision=5 WHERE id='a'",
      "INSERT INTO naming_presets VALUES('c','New','new','old',1,0,1,1,0)",
      "DELETE FROM naming_presets WHERE id='a'",
      "UPDATE naming_presets SET next_number=80,revision=5 WHERE id='a'",
      "UPDATE naming_presets SET revision=4 WHERE id='a'",
      "REPLACE INTO naming_prefixes VALUES('old','a',39)",
      "UPDATE naming_prefixes SET preset_id='b' WHERE prefix='old'",
      "DELETE FROM naming_prefixes WHERE prefix='old'",
    ])
      expect(() => db.exec(sql), sql).toThrow();
    db.exec("UPDATE naming_presets SET active=1,prefix='new',revision=5 WHERE id='a'");
    expect(() =>
      db.exec(
        "REPLACE INTO naming_presets(rowid,id,name,name_key,prefix,next_number) VALUES(1,'c','C','c','next',1)",
      ),
    ).toThrow(/rowid/);
    expect(() =>
      db.exec(
        "REPLACE INTO naming_prefixes(rowid,prefix,preset_id,used_high) VALUES(1,'new','a',81)",
      ),
    ).toThrow(/rowid/);
    assertNamingIntegrity(db);
  } finally {
    p.close();
  }
});
it('rejects inconsistent owner summaries on export and read-only reopen without touching bytes', () => {
  const { p, db, source } = fixture();
  try {
    db.exec("INSERT INTO naming_presets VALUES('c','New','new','new',41,40,1,1,1)");
    expect(() => exportDesktopJym(db, source, 'backup')).toThrow();
  } finally {
    p.close();
  }
  const file = join(source, 'project.sqlite');
  const before = readFileSync(file);
  expect(() => openProject(source)).toThrow();
  expect(readFileSync(file).equals(before)).toBe(true);
});
