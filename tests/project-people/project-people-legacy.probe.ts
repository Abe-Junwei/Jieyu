// Test-only artifacts exported by generate-people50-fixture.sh from 5cd5ac2b3.
// An old payload is never converted to or populated through the current schema.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { strFromU8, unzipSync } from 'fflate';
import { vi } from 'vitest';
import * as baseline from '../../src/db/desktop/schema';

const archive = unzipSync(readFileSync(join(process.cwd(), 'scripts/fixtures/people50.zip')));
const ddl = strFromU8(archive.ddl!);
if (
  createHash('sha256').update(ddl).digest('hex') !==
  'dfc9015c4111106db1bf9bb2e8ee3b10798ef09022e4011a7ed3aceceaa1a21a'
)
  throw Error('unexpected format 50 DDL');
export function writeLegacy(folder: string, kind: 'configured' | 'text' | 'full') {
  writeFileSync(join(folder, 'project.sqlite'), archive[kind]!);
  if (kind !== 'configured') writeFileSync(join(folder, 'a.wav'), 'synthetic');
}
export const packages50 = { jyt: archive.jyt!, jym: archive.jym!, daily: archive.daily! };

// Exercise both directions of the header check without teaching the application a second format.
export async function readers50() {
  vi.resetModules();
  // Format 50 has no conversion source column. Assert its historical column
  // contract in this synthetic reader, keeping the real 54 reader strict.
  vi.doMock('../../src/db/desktop/conversionSource', () => ({
    assertConversionIntegrity(db: import('better-sqlite3').Database) {
      const columns = db.pragma('table_info(layers)') as { name: string }[];
      if (
        columns.some((c) => c.name === 'conversion_source_json') ||
        !columns.some((c) => c.name === 'access_rights')
      )
        throw Error('unexpected format 50 layer columns');
    },
  }));
  vi.doMock('../../src/db/desktop/namingPresetSchema', () => ({
    assertNamingIntegrity(db: import('better-sqlite3').Database) {
      if (
        db
          .prepare("SELECT 1 FROM sqlite_master WHERE name IN ('naming_presets','naming_prefixes')")
          .get()
      )
        throw Error('unexpected format 50 naming tables');
    },
  }));
  vi.doMock('../../src/db/desktop/schema', () => ({
    ...baseline,
    DESKTOP_PROJECT_SCHEMA_SQL: ddl,
    DESKTOP_PROJECT_USER_VERSION: 50,
  }));
  try {
    const { openProject } = await import('../../src/db/desktop/openProject');
    const exchange = await import('../../src/db/desktop/projectExchange');
    return { openProject, exchange };
  } finally {
    vi.doUnmock('../../src/db/desktop/conversionSource');
    vi.doUnmock('../../src/db/desktop/namingPresetSchema');
    vi.doUnmock('../../src/db/desktop/schema');
    vi.resetModules();
  }
}
