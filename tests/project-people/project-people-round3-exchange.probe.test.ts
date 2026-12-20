// @vitest-environment node
import { readdirSync } from 'node:fs';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { it, expect } from 'vitest';
import { create, removeProfile } from './project-people-round2.probe';
import { issueDigest } from './project-people-serials.probe';
import { exchange, folder, sample, reopen } from './project-people-fixture.probe';
type Tables = Record<string, Record<string, unknown>[]>;
function tamper(pack: Uint8Array, change: (t: Tables) => void) {
  const entries = unzipSync(pack);
  const project = JSON.parse(strFromU8(entries['data/project.json']!)) as { tables: Tables };
  change(project.tables);
  entries['data/project.json'] = strToU8(JSON.stringify(project));
  return zipSync(entries);
}

it('rejects corrupt JYT and JYM on installation and retention without creating any project file', () => {
  const dir = folder();
  sample(dir, (db) => {
    create(db, 'a', 'a');
    create(db, 'future', 'future', 'P003');
    removeProfile(db, 'future');
    db.exec(
      "INSERT INTO participant_terms(id,kind,label,name_key) VALUES('t','role','Guide','GUIDE')",
    );
    db.exec('UPDATE speakers SET school_years=12.5,residence_years=0.5');
    const jyt = exchange.exportDesktopJyt(db);
    const jym = exchange.exportDesktopJym(db, dir, 'backup');
    const edits: Array<(t: Tables) => void> = [
      (t) => {
        t.speakers![0]!.profile_revision = '1';
      },
      (t) => {
        t.speakers![0]!.evidence_revision = '2';
      },
      (t) => {
        t.project![0]!.roster_revision = '3';
      },
      (t) => {
        t.units![0]!.interlocutor_revision = '4';
      },
      (t) => {
        t.participant_terms![0]!.revision = '5';
      },
      (t) => {
        t.project![0]!.person_high_water = 0;
      },
      (t) => {
        t.person_serials!.pop();
      },
      (t) => {
        t.person_serials![0]!.serial = '1';
      },
      (t) => {
        t.person_serials!.splice(0, 1);
        t.project![0]!.person_high_water = 0;
        t.project![0]!.person_serials_sha256 = issueDigest([{ serial: 3, automatic: 0 }]);
      },
      (t) => {
        t.speakers![0]!.field_revisions_json = '{"languageIds":1}';
      },
      (t) => {
        t.speakers![0]!.school_years = '2';
      },
      (t) => {
        t.speakers![0]!.residence_years = -1.5;
      },
    ];
    for (const change of edits) {
      const destination = folder();
      const badJym = tamper(jym, change);
      expect(exchange.isCurrentDesktopBackup(badJym)).toBe(false);
      expect(() => exchange.importDesktopJym(destination, badJym)).toThrow();
      expect(() => exchange.importDesktopJyt(destination, tamper(jyt, change))).toThrow();
      expect(readdirSync(destination)).toEqual([]);
    }
    const target = folder();
    exchange.importDesktopJyt(target, jyt);
    reopen(target, (installed) => {
      expect(installed.prepare('SELECT school_years,residence_years FROM speakers').get()).toEqual({
        school_years: 12.5,
        residence_years: 0.5,
      });
      create(installed, 'next', 'next');
      create(installed, 'last', 'last');
      expect(installed.prepare('SELECT id,code FROM speakers ORDER BY id').all()).toEqual([
        { id: 'a', code: 'P001' },
        { id: 'last', code: 'P004' },
        { id: 'next', code: 'P002' },
      ]);
    });
  });
}, 20_000);
