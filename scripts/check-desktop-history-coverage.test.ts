import { expect, it } from 'vitest';
// @ts-expect-error — Node guards expose their testable functions from .mjs.
import { checkHistoryCoverage, runHistoryCoverage } from './check-desktop-history-coverage.mjs';
// @ts-expect-error — Node guards expose their testable functions from .mjs.
import * as inventory from './lib/desktop-history-inventory.mjs';
const { historyWritePoints, operationPolicies, productHistoryPath } = inventory;

function fixture() {
  const key = 'units.get|existing|desktop:call';
  const manifest = {
    schemaVersion: 1,
    baselineCommit: '6578b2f22',
    methods: { 'units.get': [key], 'units.old': 'pending' },
    cases: {
      [key]: {
        method: 'units.get',
        branch: 'existing',
        entry: 'desktop:call',
        expectedPolicy: 'read',
        status: 'verified',
        writer: 'reader',
        test: 'historyCoverage.test.ts',
      },
    },
    writerCases: {},
    decisions: [] as unknown[],
  };
  const text = `function read() { const value = callDesktopSession('s','units.get',{}); expect(value).toEqual('original'); }
    const coverageScenarios = { '${key}': read };`;
  return {
    manifest,
    prior: structuredClone(manifest),
    current: { 'units.get': 'read', 'units.old': 'keep' },
    frozen: { 'units.get': 'keep', 'units.old': 'keep' },
    points: {} as Record<string, number>,
    frozenPoints: {},
    files: { 'historyCoverage.test.ts': text },
    priorFiles: { 'historyCoverage.test.ts': text },
  };
}

it('accepts verified scenarios alongside explicitly frozen pending methods', () => {
  expect(checkHistoryCoverage(fixture())).toEqual([]);
});

it.each([
  'unregistered',
  'pending',
  'keep',
  'empty',
  'missing body',
  'stub',
  'policy',
  'preserve',
  'removed case',
  'regressed pending',
  'skip',
  'conditional',
  'focused each',
  'assertion',
  'baseline',
])('rejects %s coverage changes', (fault) => {
  const f = fixture();
  const key = 'units.get|existing|desktop:call';
  if (fault === 'unregistered') Object.assign(f.current, { 'units.future': 'undoable' });
  if (fault === 'pending') {
    Object.assign(f.current, { 'units.future': 'keep' });
    Object.assign(f.manifest.methods, { 'units.future': 'pending' });
  }
  if (fault === 'keep') f.current['units.get'] = 'keep';
  if (fault === 'empty') f.manifest.methods['units.get'] = [];
  if (fault === 'missing body') f.files['historyCoverage.test.ts'] = '';
  if (fault === 'stub')
    f.files['historyCoverage.test.ts'] = `const coverageScenarios = { '${key}': () => {} };`;
  if (fault === 'policy') f.manifest.cases[key]!.expectedPolicy = 'undoable';
  if (fault === 'preserve') {
    f.current['units.get'] = 'preserve';
    f.manifest.cases[key]!.expectedPolicy = 'preserve';
  }
  if (fault === 'removed case') {
    delete (f.manifest.cases as Record<string, unknown>)[key];
  }
  if (fault === 'regressed pending') {
    Object.assign(f.manifest.methods, { 'units.get': 'pending' });
    f.current['units.get'] = 'keep';
  }
  if (fault === 'skip') f.files['historyCoverage.test.ts'] += `\nit.skip('retired', () => {});`;
  if (fault === 'conditional')
    f.files['historyCoverage.test.ts'] += `\nit.skipIf(true)('retired', () => {});`;
  if (fault === 'focused each')
    f.files['historyCoverage.test.ts'] += `\nit.each([1]).only('retired', () => {});`;
  if (fault === 'assertion')
    f.files['historyCoverage.test.ts'] = f.files['historyCoverage.test.ts'].replace(
      ".toEqual('original')",
      '.toBeDefined()',
    );
  if (fault === 'baseline') f.manifest.baselineCommit = 'new-baseline';
  expect(checkHistoryCoverage(f).length).toBeGreaterThan(0);
});

it('requires new writer points and duplicate writes to have explicit, executable case mappings', () => {
  const f = fixture();
  f.current['units.get'] = 'undoable';
  f.manifest.cases['units.get|existing|desktop:call']!.expectedPolicy = 'undoable';
  f.prior = structuredClone(f.manifest);
  f.points['new.ts#write|sql:exec:new'] = 1;
  expect(checkHistoryCoverage(f)).toContain(
    'unregistered history writer new.ts#write|sql:exec:new',
  );
  Object.assign(f.manifest.writerCases, {
    'new.ts#write|sql:exec:new': { count: 1, cases: ['units.get|existing|desktop:call'] },
  });
  expect(checkHistoryCoverage(f)).toEqual([]);
  f.points['new.ts#write|sql:exec:new'] = 2;
  expect(checkHistoryCoverage(f).length).toBeGreaterThan(0);
});

it('cannot register a SQL write using a read-only scenario', () => {
  const f = fixture();
  f.points['new.ts#write|sql:exec:new'] = 1;
  Object.assign(f.manifest.writerCases, {
    'new.ts#write|sql:exec:new': { count: 1, cases: ['units.get|existing|desktop:call'] },
  });
  expect(checkHistoryCoverage(f)).toContain(
    'write point cannot use a read-only scenario new.ts#write|sql:exec:new',
  );
});

it('rejects a decision that names another branch instead of authorizing the exact change', () => {
  const f = fixture();
  f.manifest.cases['units.get|existing|desktop:call']!.expectedPolicy = 'preserve';
  f.current['units.get'] = 'preserve';
  f.manifest.decisions.push({
    id: 'fixture-decision',
    kind: 'policy',
    key: 'units.other|existing|desktop:call',
    before: null,
    after: 'preserve',
    approval: 'fixture only',
    reason: 'test scope',
    dialogueDate: '2026-12-13',
    evidence: 'test',
  });
  expect(checkHistoryCoverage(f)).toContain(
    'unapproved preserve case units.get|existing|desktop:call',
  );
});

it('inventories aliases, SQL, transactions, dynamic channels, file publication and externally coordinated calls', () => {
  const source = `import Sqlite from 'better-sqlite3'; import { writeFileSync as save } from 'node:fs';
    import { setUnitsProcessing as editUnits } from './unitProcessing';
    export function write(db) { const conn = new Sqlite('p'); db.prepare('UPDATE units SET skip=1').run();
      db.transaction(() => save('p','bytes'))(); ipcMain.handle(channel, () => purgeProjectAsset()); editUnits(db, {}); }
    const handlers = { 'units.new': { run: () => db['exec'](sql) } };`;
  const points = Object.keys(historyWritePoints(source, 'electron/new.ts'));
  for (const fragment of [
    'connection:Database',
    'sql:prepare:',
    'commit:run',
    'commit:transaction',
    'file:writeFileSync',
    'ipc:channel',
    'boundary:purgeProjectAsset',
    'handlers.units.new.run|sql:exec:',
    'domain-call:setUnitsProcessing',
  ])
    expect(
      points.some((key) => key.includes(fragment)),
      fragment,
    ).toBe(true);
  expect(
    historyWritePoints(
      `function read(db) { return db.prepare('SELECT * FROM units').all(); }`,
      'read.ts',
    ),
  ).toEqual({});
  expect(productHistoryPath('src/db/desktop/new.ts')).toBe(true);
  expect(productHistoryPath('src/db/desktop/new.test.ts')).toBe(false);
  expect(productHistoryPath('src/db/desktop/historyCoverage.cases.ts')).toBe(false);
  expect(productHistoryPath('src/db/desktop/新增写入.ts')).toBe(true);
  expect(
    Object.keys(
      historyWritePoints(
        `import { ipcMain as ipc } from 'electron'; function registerNew() { ipc.handle('new-channel', write); }`,
        'electron/alias.ts',
      ),
    ).some((key) => key.includes("ipc:'new-channel'")),
  ).toBe(true);
  const extra = Object.keys(
    historyWritePoints(
      `function mutate(db) { db.pragma('user_version = 99'); fs.createWriteStream('new'); }`,
      'electron/write.ts',
    ),
  );
  expect(extra.some((key) => key.includes('sql:pragma:'))).toBe(true);
  expect(extra.some((key) => key.includes('file:createWriteStream'))).toBe(true);
});

it('parses the actual policy argument and refuses unresolved operation objects', () => {
  expect(
    operationPolicies(
      `export const desktopOperations = { 'units.read': spec<'read', unknown, unknown>('read', check) };`,
    ),
  ).toEqual({ 'units.read': 'read' });
  expect(() => operationPolicies('export const desktopOperations = makeCatalog();')).toThrow(
    'unresolved',
  );
});

it('fails when the requested comparison commit is unavailable', () => {
  expect(() => runHistoryCoverage(process.cwd(), 'history-coverage-missing-ref')).toThrow();
});
