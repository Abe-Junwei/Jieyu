import { missingFields } from './customFields';
import { expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { fixture, tempFolder } from './historyCoverage.fixture';
import { ruleTable } from '../../utils/orthographyTable';
import {
  exportDesktopJym,
  importDesktopJym,
  exportDesktopManuscriptJyt,
  importDesktopJyt,
} from './projectExchange';
import { openProject } from './openProject';
import { listBridges, type ProjectBridge } from './bridgeStore';
import { assertProjectBusinessIntegrity } from './projectIntegrity';

function setup() {
  const f = fixture(),
    scheme = (name: string) =>
      f.call<{ id: string }>('orthographies.create', {
        languageId: 'synthetic-fixture-language',
        name: { und: name },
        scriptTag: 'Latn',
        sourceType: 'user-custom',
      }).id;
  const base = {
    sourceOrthographyId: scheme('A'),
    targetOrthographyId: scheme('B'),
    sourceRevision: 0,
    targetRevision: 0,
    status: 'active',
    engine: 'table-map',
    rules: { mappings: [{ from: 'a', to: 'é' }] },
    sampleCases: [{ input: 'a', expectedOutput: 'é' }],
  };
  return { f, base };
}
it('uses longest, non-recursive whole graphemes, preserves untouched slices and normalizes only explicit output', () => {
  const mappings = [
    { from: 's', to: 'x' },
    { from: 'sh', to: 'a' },
    { from: 'a', to: 'b' },
    { from: 'é', to: '' },
    { from: 'e\u0301', to: '' },
    { from: '👩', to: 'x' },
  ];
  const table = ruleTable({ mappings }, []);
  expect(table.preview('shae\u0301👩‍🔬o\u0308')).toBe('ab👩‍🔬o\u0308');
  expect(table.evaluate('sha👩‍🔬o\u0308').unmatched).toBe(2);
  expect(table.rules.mappings).toHaveLength(5);
  expect(ruleTable({ mappings }, [], 'NFC').preview('o\u0308')).toBe('ö');
  expect(ruleTable({ mappings }, [{ input: 'é', expectedOutput: '' }]).valid).toBe(true);
  expect(ruleTable({ mappings }, [], 'NFKD').preview('Ａ')).toBe('A');
});
it('keeps an intentional deletion sample active through undo, redo and reopen', () => {
  const { f, base } = setup();
  const sampleCases = [{ input: 'a', expectedOutput: '' }];
  const row = f.call<ProjectBridge>('bridges.create', {
    ...base,
    rules: { mappings: [{ from: 'a', to: '' }] },
    sampleCases,
  });
  f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-deletion-rule'));
  expect(f.call('bridges.list', {})).toEqual([]);
  f.call('history.redo', f.request(f.projectScope, 'redo', 'redo-deletion-rule'));
  f.reopen();
  expect(f.call('bridges.list', {})).toMatchObject([{ id: row.id, status: 'active', sampleCases }]);
});
it('rejects alternate representations and invalid activations without writing', () => {
  const { f, base } = setup();
  for (const patch of [
    { sampleInput: 'a' },
    { isReversible: true },
    { engine: 'icu-rule' },
    { rules: { ...base.rules, ruleText: 'x' } },
    { rules: { mappings: [] } },
    {
      rules: {
        mappings: [
          { from: 'é', to: 'b' },
          { from: 'e\u0301', to: 'c' },
        ],
      },
    },
    { sampleCases: [{ input: 'a' }] },
    { sampleCases: [{ input: 'a', expectedOutput: 3 }] },
    { sampleCases: [{ input: 'a', expectedOutput: 'z' }] },
    { rules: { mappings: [{ from: '', to: 'b' }] } },
    { sourceRevision: 4 },
    { targetRevision: 1 },
  ]) {
    expect(() => f.call('bridges.create', { ...base, ...patch })).toThrow();
  }
  expect(listBridges(f.db)).toEqual([]);
  f.call('bridges.create', { ...base, rules: { mappings: [] }, status: 'draft' });
});
it('checks both scheme baselines, receipt replay, unchanged rows, history and target rollback', () => {
  const { f, base } = setup();
  const create = { ...base, status: 'draft', operationId: 'draft' };
  const row = f.call<ProjectBridge>('bridges.create', create);
  expect(f.call('bridges.create', create)).toEqual(row);
  const update = { ...base, id: row.id, expectedRevision: 0, operationId: 'activate' };
  f.call('bridges.update', update);
  const read = () => listBridges(f.db)[0]!;
  expect(read()).toMatchObject({ revision: 1, status: 'active' });
  expect(() => f.call('bridges.update', { ...update, operationId: 'stale' })).toThrow(/revision/);
  const history = f.state(f.projectScope);
  f.call('bridges.update', {
    ...update,
    expectedRevision: 1,
    operationId: 'same',
    rules: { mappings: [{ to: 'é', from: 'a' }] },
  });
  expect(f.state(f.projectScope)).toEqual(history);
  expect(() =>
    f.call('orthographies.update', {
      id: base.targetOrthographyId,
      scriptTag: 'Latn',
      expectedRevision: 0,
      fields: { normalization: 'NFD' },
    }),
  ).toThrow(/samples/);
  expect(
    f.db.prepare('SELECT revision FROM orthographies WHERE id=?').get(base.targetOrthographyId),
  ).toEqual({ revision: 0 });
  f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-enable'));
  expect(read()).toMatchObject({ status: 'draft', revision: 2 });
  f.call('history.redo', f.request(f.projectScope, 'redo', 'redo-enable'));
  expect(read()).toMatchObject({ status: 'active', revision: 3 });
  f.reopen();
  expect(read()).toMatchObject({ status: 'active', revision: 3 });
  expect(f.call('bridges.update', update)).toMatchObject({ revision: 1 });
  expect(read().revision).toBe(3);
  f.db.prepare('UPDATE orthography_bridges SET revision=?').run(Number.MAX_SAFE_INTEGER);
  expect(() =>
    f.call('bridges.update', {
      ...update,
      status: 'draft',
      operationId: 'overflow',
      expectedRevision: Number.MAX_SAFE_INTEGER,
    }),
  ).toThrow();
  expect(read().status).toBe('active');
});
// This exercises three real imports and 15 invalid imports with SQLite and real filesystem cleanup.
it('round trips a referenced rule via JYT, JYM and backup and refuses invalid tables atomically', () => {
  const { f, base } = setup();
  const d = f.call<{ id: string; revision: number }>('customFields.createDefinition', {
    name: { und: 'Source' },
    targetType: 'orthography-bridge',
    fieldType: 'text',
    required: true,
  });
  const row = f.call<ProjectBridge>('bridges.create', {
    ...base,
    operationId: 'new-table',
    definitionRevisions: [{ definitionId: d.id, revision: d.revision }],
    fieldValues: { [d.id]: 'evidence' },
  });
  const id = f.a.unit.layerId;
  f.call('layers.metadata.update', {
    id,
    baseline: f.call<{ baseline: string }>('layers.metadata.get', { id }).baseline,
    patch: { orthographyId: base.sourceOrthographyId, bridgeId: row.id },
    operationId: 'select-table',
  });
  const expected = listBridges(f.db);
  for (const [bytes, install] of [
    [exportDesktopManuscriptJyt(f.db, [f.a.scope.slice('manuscript/'.length)]), importDesktopJyt],
    [exportDesktopJym(f.db, f.folder), importDesktopJym],
    [exportDesktopJym(f.db, f.folder, 'backup'), importDesktopJym],
  ] as const) {
    const dir = tempFolder('rule-ok-');
    install(dir, bytes);
    const p = openProject(dir);
    try {
      expect(listBridges(p.db)).toEqual(expected);
    } finally {
      p.close();
    }
    const files = unzipSync(bytes);
    const data = JSON.parse(strFromU8(files['data/project.json']!));
    for (const patch of [{ revision: '0' }, { revision: '1e2' }, { id: '' }, { badField: true }]) {
      const invalid = structuredClone(data);
      if ('badField' in patch)
        invalid.tables.custom_field_values.find(
          (v: { target_id: string }) => v.target_id === row.id,
        ).value_json = '42';
      else Object.assign(invalid.tables.orthography_bridges[0], patch);
      const dest = tempFolder('bridge-payload-');
      files['data/project.json'] = strToU8(JSON.stringify(invalid));
      expect(() => install(dest, zipSync(files))).toThrow();
      expect(readdirSync(dest)).toEqual([]);
    }
    data.tables.orthography_bridges[0].rules_json = JSON.stringify({
      mappings: [
        { from: 'é', to: 'a' },
        { from: 'e\u0301', to: 'b' },
      ],
    });
    files['data/project.json'] = strToU8(JSON.stringify(data));
    const bad = tempFolder('rule-bad-');
    expect(() => install(bad, zipSync(files))).toThrow(/conflicting|invalid/);
    expect(readdirSync(bad)).toEqual([]);
  }
  f.db.prepare("UPDATE orthography_bridges SET sample_cases_json='[{}]'").run();
  expect(() => assertProjectBusinessIntegrity(f.db)).toThrow();
  expect(() => f.reopen()).toThrow();
}, 30_000);

it('blocks removing bridges referenced from a separate manuscript history', () => {
  const { f, base } = setup();
  const d = f.call<{ id: string; revision: number }>('customFields.createDefinition', {
    name: { und: 'Link' },
    targetType: 'manuscript',
    fieldType: 'ref',
    targetTypes: ['orthography-bridge'],
    cardinality: 'one',
  });
  const row = f.call<ProjectBridge>('bridges.create', { ...base, operationId: 'create-linked' });
  f.call('customFields.setValue', {
    definitionId: d.id,
    expectedRevision: d.revision,
    targetId: f.a.scope.slice('manuscript/'.length),
    targetType: 'manuscript',
    value: { targetType: 'orthography-bridge', targetId: row.id },
    operationId: 'link',
  });
  const before = f.histories();
  expect(() => f.call('history.undo', f.request(f.projectScope, 'undo', 'held-bridge'))).toThrow(
    /in use/,
  );
  expect(f.histories()).toEqual(before);
  expect(listBridges(f.db)).toEqual([row]);
  expect(
    f.db.prepare("SELECT 1 FROM edit_receipts WHERE operation_id='held-bridge'").get(),
  ).toBeUndefined();
  f.call('history.undo', f.request(f.a.scope, 'undo', 'unlink'));
  f.call('history.undo', f.request(f.projectScope, 'undo', 'free-bridge'));
  expect(listBridges(f.db)).toEqual([]);
});
it('rejects an abandoned revision after undoing and redoing creation', () => {
  const { f, base } = setup();
  const { id } = f.call<ProjectBridge>('bridges.create', { ...base, operationId: 'c' });
  f.call('bridges.update', { ...base, id, status: 'draft', expectedRevision: 0, operationId: 'u' });
  for (const op of ['u', 'c'])
    f.call('history.undo', f.request(f.projectScope, 'undo', 'back-' + op));
  f.call('history.redo', f.request(f.projectScope, 'redo', 'again'));
  expect(listBridges(f.db)[0]?.revision).toBe(3);
  expect(() => f.call('bridges.update', { ...base, id, expectedRevision: 1 })).toThrow(/revision/);
});

it('preserves out-of-scope bridge references in JYT and reports missing required targets', () => {
  const { f, base } = setup();
  const field = f.call<{ id: string; revision: number }>('customFields.createDefinition', {
    name: { und: 'Related manuscript' },
    targetType: 'orthography-bridge',
    fieldType: 'ref',
    required: true,
    targetTypes: ['manuscript'],
    cardinality: 'one',
  });
  const create = (targetId: string) =>
    f.call<ProjectBridge>('bridges.create', {
      ...base,
      definitionRevisions: [{ definitionId: field.id, revision: field.revision }],
      fieldValues: { [field.id]: { targetType: 'manuscript', targetId } },
    });
  expect(() => create('missing')).toThrow();
  const b = create(f.b.scope.slice('manuscript/'.length));
  const id = f.a.unit.layerId;
  f.call('layers.metadata.update', {
    id,
    baseline: f.call<{ baseline: string }>('layers.metadata.get', { id }).baseline,
    patch: { orthographyId: base.sourceOrthographyId, bridgeId: b.id },
    operationId: 'use-table',
  });
  expect(missingFields(f.db, 'orthography-bridge', b.id)).toEqual([]);
  const dest = tempFolder('rule-external-');
  importDesktopJyt(dest, exportDesktopManuscriptJyt(f.db, [f.a.scope.slice('manuscript/'.length)]));
  const p = openProject(dest);
  try {
    expect(p.db.prepare('SELECT count(*) AS n FROM manuscripts').get()).toEqual({ n: 1 });
    expect(missingFields(p.db, 'orthography-bridge', b.id)).toEqual([field.id]);
    expect(listBridges(p.db)[0]?.id).toBe(b.id);
  } finally {
    p.close();
  }
});

it('fills newly required fields on activation and restores the missing state on undo', () => {
  const { f, base } = setup();
  const { id } = f.call<ProjectBridge>('bridges.create', { ...base, status: 'draft' });
  const field = f.call<{ id: string; revision: number }>('customFields.createDefinition', {
    name: { und: 'Basis' },
    targetType: 'orthography-bridge',
    fieldType: 'text',
    required: true,
  });
  const patch = { ...base, id, expectedRevision: 0 };
  expect(() => f.call('bridges.update', patch)).toThrow();
  expect(listBridges(f.db)[0]?.missingRequired).toEqual([field.id]);
  f.call('bridges.update', {
    ...patch,
    fieldValues: { [field.id]: 'verified' },
    definitionRevisions: [{ definitionId: field.id, revision: field.revision }],
  });
  expect(listBridges(f.db)[0]?.missingRequired).toEqual([]);
  f.call('history.undo', f.request(f.projectScope, 'undo', 'unfill'));
  expect(listBridges(f.db)[0]).toMatchObject({
    missingRequired: [field.id],
    status: 'draft',
    revision: 2,
  });
  f.call('history.redo', f.request(f.projectScope, 'redo', 'refill'));
  expect(listBridges(f.db)[0]).toMatchObject({
    missingRequired: [],
    status: 'active',
    revision: 3,
  });
});
