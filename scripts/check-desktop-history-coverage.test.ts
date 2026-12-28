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
    methods: { 'units.get': [key] },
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
  const text = `function read(verify) { verify({}); const value = callDesktopSession('s','units.get',{}); expect(value).toEqual('original'); }
    const coverageScenarios = { '${key}': read };`;
  return {
    manifest,
    prior: structuredClone(manifest),
    current: { 'units.get': 'read' },
    frozen: { 'units.get': 'keep', 'units.old': 'keep' },
    points: {} as Record<string, number>,
    frozenPoints: {},
    files: { 'historyCoverage.test.ts': text },
    priorFiles: { 'historyCoverage.test.ts': text },
  };
}

it('requires verified scenarios even for frozen methods', () => {
  const f = fixture();
  expect(checkHistoryCoverage(f)).toEqual([]);
  Object.assign(f.current, { 'units.old': 'keep' });
  Object.assign(f.manifest.methods, { 'units.old': 'pending' });
  expect(checkHistoryCoverage(f)).toEqual(['pending history method units.old']);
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
  Object.assign(f.manifest.cases['units.get|existing|desktop:call']!, {
    decisionId: 'fixture-decision',
  });
  f.prior = structuredClone(f.manifest);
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
  Object.assign(f.manifest.decisions[0] as object, { key: 'units.get|existing|desktop:call' });
  expect(checkHistoryCoverage(f)).toEqual([]);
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

it('rejects an unregistered IPC bypass even if someone attaches a real scenario for another channel', () => {
  const f = fixture();
  const point = "electron/new.ts#register|ipc:'desktop:bypass'";
  f.points = historyWritePoints(
    "function register() { ipcMain.handle('desktop:bypass', write); }",
    'electron/new.ts',
  );
  Object.assign(f.manifest.writerCases, {
    [point]: { count: 1, cases: ['units.get|existing|desktop:call'] },
  });
  expect(checkHistoryCoverage(f)).toContain(`unregistered history entry ${point} (desktop:bypass)`);
  Object.assign(f.manifest, { entries: { 'desktop:bypass': 'write' } });
  expect(checkHistoryCoverage(f)).toContain(`wrong entry for history writer ${point}`);
});

it('expands the creation registrar and leaves unknown dynamic expressions requiring a mapping', () => {
  const file = 'electron/projectCreationIpc.ts';
  const points = historyWritePoints(
    "function registerProjectCreationIpc() { register('create', create); register(next(), run); }",
    file,
  );
  expect([...inventory.historyChannels(points).values()]).toEqual([
    'desktop:create',
    file + '#registerProjectCreationIpc|ipc:next()',
  ]);
});

it('rejects an unknown clear even with a registered method, policy and executable body', () => {
  const f = fixture();
  f.current['units.get'] = 'clear';
  f.manifest.cases['units.get|existing|desktop:call']!.expectedPolicy = 'clear';
  f.prior = structuredClone(f.manifest);
  expect(checkHistoryCoverage(f)).toEqual(['unknown clear method units.get']);
});

it('does not let an unrelated function replace a removed assertion on a protected key', () => {
  const f = fixture();
  const file = 'historyCoverage.test.ts';
  f.files[file] =
    f.files[file].replace(".toEqual('original')", '.toBeDefined()') +
    "function unrelated(value) { expect(value).toEqual('original'); }";
  expect(checkHistoryCoverage(f)).toEqual([
    "removed history scenario assertion units.get|existing|desktop:call: expect(value).toEqual('original')",
  ]);
});

it('rejects a scenario with calls and assertions but no primary verification', () => {
  const f = fixture();
  const file = 'historyCoverage.test.ts';
  f.files[file] = f.files[file].replace('verify({});', '');
  expect(checkHistoryCoverage(f)).toContain(
    'missing executable history scenario units.get|existing|desktop:call',
  );
});

it('protects the public executor call even if every assertion remains', () => {
  const f = fixture();
  f.priorFiles['historyCoverage.test.ts'] +=
    'runCoverageEffect(entry.expectedPolicy, method, effect);';
  expect(checkHistoryCoverage(f)).toContain(
    'removed history executor historyCoverage.test.ts: runCoverageEffect(entry.expectedPolicy, method, effect)',
  );
});

it('checks handler symbols, coordination and the exchange table independently of case registration', () => {
  const f = fixture();
  const key = 'units.get|existing|desktop:call';
  const file = 'src/db/desktop/desktopCall.ts';
  const dispatch = inventory.historyHandlers({
    [file]: `const operationHandlers = { 'units.get': { run: () => getUnit() }, ...desktopExchangeHandlers };
      const externallyCoordinated = { 'units.old': true };`,
    'src/db/desktop/exchangeCommands.ts':
      "const desktopExchangeHandlers = { 'units.old': {run: () => save()} };",
  });
  const oldKey = 'units.old|existing|desktop:call';
  Object.assign(f.current, { 'units.old': 'undoable' });
  Object.assign(f.manifest.methods, { 'units.old': [oldKey] });
  Object.assign(f.manifest.cases, {
    [oldKey]: {
      ...f.manifest.cases[key],
      method: 'units.old',
      expectedPolicy: 'undoable',
      writer: 'src/db/desktop/exchangeCommands.ts#desktopExchangeHandlers.units.old.run',
    },
  });
  f.files['historyCoverage.test.ts'] = f.files['historyCoverage.test.ts'].replace(
    'read };',
    "read, 'units.old|existing|desktop:call': read };",
  );
  f.manifest.cases[key]!.writer = file + '#operationHandlers.units.get.run';
  f.prior = structuredClone(f.manifest);
  const point = file + "#handle|ipc:'desktop:call'";
  const input = { ...f, dispatch, points: { [point]: 1 }, frozenPoints: { [point]: 1 } };
  const mappings = {
    handlers: { 'units.get': 'AR getUnit', 'units.old': 'DX save' },
    entries: { 'desktop:call': 'runContract' },
    coordinated: { 'units.old': 'external' },
  };
  Object.assign(f.manifest, mappings);
  expect(checkHistoryCoverage(input)).toEqual([]);
  mappings.handlers['units.get'] = 'AR unrelated';
  mappings.coordinated['units.old'] = '';
  expect(checkHistoryCoverage(input)).toEqual([
    'missing or stale handler mapping ' + file + '#operationHandlers.units.get.run',
    'missing or stale external coordination units.old',
  ]);
});

it('detects receipt rerouting even when no writer or method was added', () => {
  const f = fixture();
  const file = 'src/db/desktop/desktopCall.ts';
  f.frozenPoints = historyWritePoints("const EDIT_METHODS = { skip: 'units.get' };", file);
  f.points = historyWritePoints("const EDIT_METHODS = { skip: 'units.old' };", file);
  const point = file + '#EDIT_METHODS.skip|receipt:units.old';
  expect(checkHistoryCoverage(f)).toEqual(['unregistered history writer ' + point]);
  Object.assign(f.manifest.writerCases, {
    [point]: { count: 1, cases: ['units.get|existing|desktop:call'] },
  });
  expect(checkHistoryCoverage(f)).toEqual(['wrong method for receipt route ' + point]);
});

it('requires explicit approval for irreversible purge even under history policy', () => {
  const f = fixture();
  const key = 'units.get|existing|desktop:call';
  Object.assign(f.manifest.cases[key]!, { method: 'assets.purge', expectedPolicy: 'history' });
  expect(checkHistoryCoverage(f)).toContain('unapproved purge case ' + key);
});

it('limits device preference registration to the approved point and requires its evidence', () => {
  const f = fixture();
  const point =
    'electron/distributionPreferences.ts#distributionPreferences.save|file:writeFileSync';
  const evidence = 'tests/e2e-desktop/project-creation-form.spec.ts';
  f.points[point] = 1;
  expect(checkHistoryCoverage(f)).toEqual(['unregistered history writer ' + point]);
  f.manifest.decisions.push({
    id: 'D-place-search-device-preference',
    kind: 'device-preference',
    key: 'place-search',
    before: null,
    after: 'encrypted-device-only',
    approval: 'Approved for this device preference',
    reason: 'Stored outside the project',
    dialogueDate: '2026-12-14',
    evidence,
  });
  expect(checkHistoryCoverage(f)).toEqual([
    'missing enabled place search preference evidence for encryption, reopening or removal',
  ]);
  Object.assign(f.files, {
    [evidence]: `test('settings', async () => {
      expect(fs.readFileSync(saved).includes('pk.synthetic')).toBe(false);
      expect(await getSummary()).toEqual(persisted ? { provider: 'locationiq' } : null);
      expect(fs.existsSync(path.join(profile, 'preferences', 'place-search.bin'))).toBe(false);
    });`,
  });
  expect(checkHistoryCoverage(f)).toEqual([]);
  const sql = 'electron/distributionPreferences.ts#distributionPreferences.save|sql:exec:project';
  f.points[point] = 2;
  f.points[sql] = 1;
  expect(checkHistoryCoverage(f)).toEqual([
    'unregistered history writer ' + point,
    'unregistered history writer ' + sql,
  ]);
});

it('ties retained XYZ validation to the approved device preference and exact call count', () => {
  const f = fixture();
  const point =
    'electron/distributionPreferences.ts#storedMap.savedXyz|domain-call:validateBasemap';
  const evidence = 'tests/e2e-desktop/project-creation-form.spec.ts';
  f.points[point] = 1;
  expect(checkHistoryCoverage(f)).toEqual(['unregistered history writer ' + point]);
  f.manifest.decisions.push({
    id: 'D-xyz-basemap-device-preference',
    kind: 'device-preference',
    key: 'xyz-basemap',
    before: null,
    after: 'encrypted-device-only',
    approval: 'Approved for this device preference',
    reason: 'Stored outside the project',
    dialogueDate: '2026-12-14',
    evidence,
  });
  Object.assign(f.files, {
    [evidence]: `test('basemap', async () => {
      expect(fs.readFileSync(basemapFile).includes('xyz-synthetic')).toBe(false);
      expect(await getBasemap()).toEqual(basemapPersisted ? { host: 'tiles.example.test' } : null);
      expect(fs.existsSync(path.join(profile, 'preferences', 'basemap.bin'))).toBe(false);
    });`,
  });
  expect(checkHistoryCoverage(f)).toEqual([]);
  f.points[point] = 2;
  expect(checkHistoryCoverage(f)).toEqual(['unregistered history writer ' + point]);
});

it('requires CLI file publication evidence and rejects extra writes', async () => {
  const { readFileSync } = await import('node:fs');
  const f = fixture();
  const path = 'src/desktop/cli/runCli.test.ts';
  const text = readFileSync(path, 'utf8');
  const point = 'src/desktop/cli/commands.ts#publish|file:linkSync';
  const refused = ['unregistered history writer ' + point];
  f.points[point] = 1;
  for (const source of [
    text.replace('not.toContain(secret)', 'toBeDefined()'),
    text.replace('readdirSync(dest)', '[]'),
    text.replace('readdirSync(collisionDest)', '[]'),
    text.replace('it.each', 'it.skip.each'),
  ]) {
    Object.assign(f.files, { [path]: source });
    expect(checkHistoryCoverage(f)).toEqual(refused);
  }
  Object.assign(f.files, { [path]: text });
  expect(checkHistoryCoverage(f)).toEqual([]);
  f.points[point] = 2;
  expect(checkHistoryCoverage(f)).toEqual(refused);
});

it('requires discovery privacy and schema checks at the reviewed call sites', async () => {
  const { readFileSync } = await import('node:fs');
  for (const [path, point, assertion, count = 1] of [
    [
      'src/desktop/cli/deviceQuery.test.ts',
      'src/desktop/cli/deviceCommand.ts#check.sensitive|domain-call:readAssetSensitivity',
      "expect(result.items[0].deleted).toMatchObject([{ id: 'ordinary', kind: 'asset' }])",
    ],
    [
      'src/desktop/cli/queryPrivacy.test.ts',
      'src/db/desktop/formalDetails.ts#metadataDetail.common.title|domain-call:publicTitle',
      "expect(result.stdout).not.toContain('path-sentinel')",
    ],
    [
      'src/desktop/cli/queryPrivacy.test.ts',
      'src/db/desktop/formalAssets.ts#targets|domain-call:publicSearchMatch',
      "expect(find('path-sentinel')).toMatchObject({ items: [], total: 0, totalExact: true })",
    ],
    [
      'src/desktop/cli/presetQuery.test.ts',
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalMaterial',
      'expect(result.items, command).toMatchObject(expected)',
    ],
    [
      'src/db/desktop/formalOverview.test.ts',
      'src/db/desktop/formalOverview.ts#formalOverview.{\n    project,\n    manuscripts,\n    progress,\n    recordings,\n    contentCounts,\n    languageDirectory,\n    attachmentCount,\n  }|domain-call:readProjectOverview',
      'expect(item.progress).toEqual(desktop.progress)',
    ],
    [
      'src/db/desktop/formalNaming.test.ts',
      'src/db/desktop/formalNaming.ts#formalNaming.presets|domain-call:listNamingPresets',
      "expect(formalNaming(db, 'naming.list', {})).toEqual(list)",
    ],
    [
      'src/db/desktop/formalMaterial.test.ts',
      'src/db/desktop/formalMaterial.ts#formalMaterial.sensitive|domain-call:readAssetSensitivity',
      'expect(rows).toEqual([{ ...manuscript, ...expected }])',
    ],
    [
      'src/desktop/cli/mediaQuery.test.ts',
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalNotes',
      'expect(result.items, command).toMatchObject(expected)',
    ],
    [
      'src/db/desktop/formalRecordings.test.ts',
      'src/db/desktop/formalRecordings.ts#clips|domain-call:listRecordings',
      'expect(rows).toEqual(expected)',
    ],
    [
      'src/db/desktop/formalNotes.test.ts',
      'src/db/desktop/formalNotes.ts#formalNotes|domain-call:getManuscript',
      "expect(unit[0]).not.toHaveProperty('provenance')",
    ],
    [
      'src/db/desktop/formalMedia.test.ts',
      'src/db/desktop/formalMedia.ts#formalMedia|domain-call:listActiveMedia',
      'expect(rows).toEqual(expected)',
    ],
    [
      'src/desktop/cli/languageQuery.test.ts',
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalLanguageUses',
      'expect(result.items, command).toMatchObject(expected)',
    ],
    [
      'src/db/desktop/formalLayerLanguages.test.ts',
      'src/db/desktop/formalLayerLanguages.ts#activeLinks.links|domain-call:listLayerLinks',
      'expect(rows).toEqual(members)',
    ],
    [
      'src/db/desktop/formalLanguageUses.test.ts',
      'src/db/desktop/formalLanguageUses.ts#formalLanguageUses|domain-call:getProjectLanguage',
      'expect(counts).toHaveLength(1)',
    ],
    [
      'src/db/desktop/formalCatalog.test.ts',
      'src/db/desktop/formalCatalog.ts#formalCatalog|domain-call:listProjectLanguages',
      'expect(bridges).toHaveLength(1)',
    ],
    [
      'src/desktop/cli/filteredQuery.test.ts',
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalAssets',
      "expect(stale.error).toBe('staleCursor')",
    ],
    [
      'src/db/desktop/formalFields.test.ts',
      'src/db/desktop/formalFields.ts#definitions|domain-call:listDefinitions',
      'expect(results).toEqual(expected)',
    ],
    [
      'src/db/desktop/formalPeople.test.ts',
      'src/db/desktop/formalPeople.ts#profile.{ data, materials, durationMs }|domain-call:participantDetail',
      'expect(rows).toEqual(directory)',
    ],
    [
      'src/db/desktop/formalAssets.test.ts',
      'src/db/desktop/formalAssets.ts#targets.page|domain-call:searchAssetTargets',
      'expect(references).toHaveLength(2)',
    ],
    [
      'src/desktop/cli/detailQuery.test.ts',
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalDetails',
      "expect(rejected).not.toHaveProperty('items')",
    ],
    [
      'src/db/desktop/formalDetails.test.ts',
      'src/db/desktop/formalDetails.ts#metadataDetail.snapshot|domain-call:publicMetadata',
      "expect(result).toHaveProperty('forms.ranges', [range])",
    ],
    [
      'src/desktop/cli/formalQuery.test.ts',
      'src/db/desktop/formalPage.ts#formalPage|domain-call:withReadOnlyProject',
      "expect(stale).not.toHaveProperty('items')",
    ],
    [
      'src/db/desktop/formalRead.test.ts',
      'src/db/desktop/formalRead.ts#formalRows|domain-call:listManuscripts',
      'expect(members).toEqual(roster.map(pick))',
    ],
    [
      'src/desktop/cli/discovery.test.ts',
      'src/desktop/cli/discovery.ts#query.results|domain-call:speakerSummary',
      'expect(emits(committed)).toBe(true)',
      2,
    ],
    [
      'src/desktop/cli/cli.process.test.ts',
      'src/desktop/cli/speakerCommand.ts#key|file:writeFileSync',
      "expect(killed.stdout).toBe('')",
    ],
    [
      'src/db/desktop/standaloneSpeaker.test.ts',
      'src/db/desktop/standaloneSpeaker.ts#checked|domain-call:codeKey',
      "expect(call(folder, request, 'verify')).toEqual(result)",
    ],
    [
      'src/desktop/cli/cli.process.test.ts',
      'src/desktop/cli/runCli.ts#runCli|domain-call:discover',
      'expect(files()).toEqual(initial)',
    ],
    [
      'src/desktop/cli/discovery.test.ts',
      'src/desktop/cli/commands.ts#argumentsFor.spec|domain-call:invocationResult',
      'expect(accepts(spec.examples.invalid)).toBe(false)',
    ],
  ] as const) {
    const f = fixture();
    const source = readFileSync(path, 'utf8');
    f.points[point] = count;
    Object.assign(f.files, { [path]: source.replaceAll(assertion, 'expect(true).toBe(true)') });
    expect(checkHistoryCoverage(f)).toEqual(['unregistered history writer ' + point]);
    Object.assign(f.files, { [path]: source });
    expect(checkHistoryCoverage(f)).toEqual([]);
    if (count > 1) {
      f.points[point] = count - 1;
      expect(checkHistoryCoverage(f)).toEqual(['unregistered history writer ' + point]);
    }
    f.points[point] = count + 1;
    expect(checkHistoryCoverage(f)).toEqual(['unregistered history writer ' + point]);
  }
});
