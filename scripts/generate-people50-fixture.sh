#!/usr/bin/env bash
# Rebuild only from the last 50 implementation. This intentionally uses its exporter, not a 51 conversion.
set -euo pipefail
repo="$(git rev-parse --show-toplevel)"
cd "$repo"
copy="$(mktemp -d "${TMPDIR:-/tmp}/people-50.XXXXXXXX")"
echo "Synthetic fixture workspace: $copy"
git archive 5cd5ac2b353c955221e23eb914ec4bf4cd4aa2a4 | tar -x -C "$copy"
ln -s "$repo/node_modules" "$copy/node_modules"
cd "$copy"
cat > scripts/legacy-fixture.test.ts <<'TEST'
// @vitest-environment node
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { openConfiguredFixture } from '../src/test/desktopConfiguredFixture';
import { openProject } from '../src/db/desktop/openProject';
import { saveDailyProjectBackup } from '../src/db/desktop/dailyBackup';
import { DESKTOP_PROJECT_USER_VERSION, DESKTOP_PROJECT_SCHEMA_SQL } from '../src/db/desktop/schema';
import { exportDesktopJym, exportDesktopJyt, isCurrentDesktopBackup } from '../src/db/desktop/projectExchange';
import { seed } from './project-people.probe';
it('creates only synthetic 50 libraries and packages', () => {
  expect(DESKTOP_PROJECT_USER_VERSION).toBe(50);
  const files:Record<string,Uint8Array>={ddl:strToU8(DESKTOP_PROJECT_SCHEMA_SQL)};
  mkdirSync('backups');
  for(const name of ['configured','text','full']){
    mkdirSync(name);
    const p=openConfiguredFixture(name);
    try {
      if(name==='configured'){
        files.daily=readFileSync(saveDailyProjectBackup({db:p.db,folder:name,backupDir:'backups',now:new Date(2026,11,17,12)}));
        expect(isCurrentDesktopBackup(files.daily)).toBe(true);
      } else {
        const [unit]=seed(p,name);
        p.db.prepare("UPDATE units SET addressee='Same' WHERE id=?").run(unit);
        if(name==='full'){
          p.db.exec(`INSERT INTO speakers(id,name,role,language_ids_json,created_at,updated_at) VALUES('legacy','Same','speaker','["synthetic-fixture-language"]','t','t')`);
          p.db.prepare("UPDATE units SET speaker_id='legacy' WHERE id=?").run(unit);
          files.jym=exportDesktopJym(p.db,name,'backup');
          files.jyt=exportDesktopJyt(p.db);
          expect(isCurrentDesktopBackup(files.jym)).toBe(true);
        }
      }
    } finally { p.close(); }
    openProject(name).close();
    files[name]=readFileSync(name+'/project.sqlite');
  }
  writeFileSync('people50.zip',zipSync(files,{level:9}));
});
TEST
node_modules/.bin/vitest run scripts/legacy-fixture.test.ts --no-cache
cp people50.zip "$repo/scripts/fixtures/"
