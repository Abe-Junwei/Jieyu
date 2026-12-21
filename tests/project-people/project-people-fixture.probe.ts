import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, afterAll, afterEach, expect, vi } from 'vitest';
import * as baseline from '../../src/db/desktop/schema';
import { trialDdl, trialVersion } from './project-people-round2.schema';
import { checkPeoplePayload, projectPeople } from './project-people-exchange.probe';
import { checkCandidate } from './project-people-round2.probe';
import { seedLayer, time } from './project-people.probe';

let fixture: typeof import('../../src/test/desktopConfiguredFixture').openConfiguredFixture;
export let opening: typeof import('../../src/db/desktop/openProject');
export let exchange: typeof import('../../src/db/desktop/projectExchange');
export let daily: typeof import('../../src/db/desktop/dailyBackup');
let anonymous = false;
export function anonymousJyt(db: Db, ids: readonly string[]) {
  anonymous = true;
  try {
    return exchange.exportDesktopManuscriptJyt(db, ids);
  } finally {
    anonymous = false;
  }
}
beforeAll(async () => {
  expect(baseline.DESKTOP_PROJECT_USER_VERSION).toBe(52);
  vi.resetModules();
  vi.doMock('../../src/db/desktop/schema', () => ({
    ...baseline,
    DESKTOP_PROJECT_SCHEMA_SQL: trialDdl,
    DESKTOP_PROJECT_USER_VERSION: trialVersion,
  }));
  // Exercise existing installation transactions and public reopen with candidate-only checks.
  vi.doMock('../../src/db/desktop/projectIntegrity', async (original) => {
    const base = await original<typeof import('../../src/db/desktop/projectIntegrity')>();
    return {
      ...base,
      assertProjectBusinessIntegrity(
        ...args: Parameters<typeof base.assertProjectBusinessIntegrity>
      ) {
        base.assertProjectBusinessIntegrity(...args);
        checkCandidate(args[0]);
      },
    };
  });
  vi.doMock('../../src/db/desktop/projectExchangePayload', async (original) => {
    const base = await original<typeof import('../../src/db/desktop/projectExchangePayload')>();
    return {
      ...base,
      assertCurrentProjectPayload(...args: Parameters<typeof base.assertCurrentProjectPayload>) {
        checkPeoplePayload(args[0], args[1]);
        base.assertCurrentProjectPayload(...args);
      },
      insertProjectPayload(...args: Parameters<typeof base.insertProjectPayload>) {
        checkPeoplePayload(args[1], args[2]);
        base.insertProjectPayload(...args);
      },
    };
  });
  // The anonymous non-video experiment is independent from ordinary single-manuscript
  // exchange. Finish normal scoping first, then assign fresh identities and a fresh ledger.
  vi.doMock('../../src/db/desktop/exchangePeople', async (original) => {
    const base = await original<typeof import('../../src/db/desktop/exchangePeople')>();
    return {
      ...base,
      finishScopedPeople(t: Parameters<typeof base.finishScopedPeople>[0]) {
        base.finishScopedPeople(t);
        if (anonymous) projectPeople(t);
      },
    };
  });
  fixture = (await import('../../src/test/desktopConfiguredFixture')).openConfiguredFixture;
  opening = await import('../../src/db/desktop/openProject');
  exchange = await import('../../src/db/desktop/projectExchange');
  daily = await import('../../src/db/desktop/dailyBackup');
});
afterAll(() => {
  vi.doUnmock('../../src/db/desktop/projectExchangePayload');
  vi.doUnmock('../../src/db/desktop/exchangePeople');
  vi.doUnmock('../../src/db/desktop/projectIntegrity');
  vi.doUnmock('../../src/db/desktop/schema');
  vi.resetModules();
});
const roots: string[] = [];
export const folder = () => {
  const dir = mkdtempSync(join(tmpdir(), 'jy-person-trial-'));
  roots.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});
export type Db = ReturnType<typeof fixture>['db'];
export function sample(
  dir: string,
  run: (db: Db, mid: string, project: ReturnType<typeof fixture>, layerId: string) => void,
) {
  const p = fixture(dir);
  try {
    const { layer, manuscript } = seedLayer(p, dir);
    for (const [idx, id] of ['u', 'v'].entries()) {
      p.db
        .prepare(
          'INSERT INTO units(id,layer_id,start_ms,end_ms,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',
        )
        .run(id, layer.id, idx * 1000, idx * 1000 + 1000, idx, time, time);
    }
    run(p.db, manuscript.id, p, layer.id);
  } finally {
    p.close();
  }
}
export function reopen(dir: string, read: (db: Db) => void) {
  const id = opening.readExistingProjectIdentity(dir);
  const p = opening.openProject(dir, trialDdl, id);
  try {
    expect(p.db.pragma('foreign_key_check')).toEqual([]);
    read(p.db);
  } finally {
    p.close();
  }
}
