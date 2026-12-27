import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { baseline, summarize } from './cli-baseline.mjs';
import { checkGuide } from './cli-guide.mjs';
import { outcomes } from './cli-results.mjs';

function fixture() {
  const read = (name) => JSON.parse(readFileSync('scripts/' + name + '.json', 'utf8'));
  const history = read('desktop-history-coverage');
  const host = read('cli-host');
  const sites = new Map(Object.keys(history.methods).map((k) => [k, ['src/pages/Example.tsx:1']]));
  return {
    history,
    host,
    sites,
    hostKeys: [...new Set(host.flatMap((r) => r[3]))].sort(),
    traces: read('cli-traces'),
  };
}

test('P0 distinguishes product results from GUI parity and includes restricted tasks', () => {
  const rows = baseline(fixture());
  const gui = rows.filter((r) => r.domain !== 'cli');
  assert.deepEqual(summarize(rows), {
    total: 259,
    covered: 11,
    gap: 236,
    restricted: 12,
    excluded: 148,
    rate: '4.25%',
  });
  assert.equal(summarize(gui).total, 253);
  assert.equal(summarize(gui).covered, 5);
  assert.equal(summarize([]).rate, '—');
  const status = (id) => rows.find((r) => r.id === id)?.status;
  assert.equal(status('layers.move'), 'excluded');
  assert.equal(status('units.split#cut'), 'excluded');
  assert.equal(status('units.split#direct/untimed'), 'gap');
  assert.equal(status('units.updateBoundary'), 'excluded');
  assert.equal(status('participants.save#edit'), 'gap');
  assert.equal(status('participants.save#edit/consent'), 'restricted');
  assert.equal(status('center.purgeAsset'), 'restricted');
  assert.equal(status('assets.purge'), 'excluded');
  assert.equal(status('speakers.create'), 'excluded');
  assert.equal(status('speakers.list/roster'), 'covered');
});

test('a missing scenario, stale branch name or unregistered channel blocks the report', () => {
  const f = fixture();
  assert.throws(
    () => baseline({ ...f, decisions: outcomes.replace(/\nunits.delete#tree [^\n]+/, '') }),
    /unmapped units.delete#tree/,
  );
  assert.throws(
    () => baseline({ ...f, decisions: outcomes.replace('units.delete#tree', 'units.delete#bad') }),
    /unknown branch/,
  );
  f.hostKeys.push('unexpected');
  assert.throws(() => baseline(f), /host channel drift/);
});

test('a repeated result or merging task and exclusion fails even across surfaces', () => {
  const f = fixture();
  const duplicate = structuredClone(f.host[0]);
  assert.throws(() => baseline({ ...f, host: [...f.host, duplicate] }), /duplicate id/);
  duplicate[0] = 'other.inspect';
  duplicate[2] = 'gap';
  assert.throws(() => baseline({ ...f, host: [...f.host, duplicate] }), /duplicate result/);
  assert.throws(
    () => baseline({ ...f, decisions: outcomes + 'layers.move 重复排序' }),
    /conflicting decision/,
  );
});

test('a view forwarding table is not a consumer', () => {
  const f = fixture();
  f.sites.set('units.list', ['src/desktop/transcriptionViewMethods.ts:21']);
  assert.throws(() => baseline(f), /missing renderer site/);
});

test('read history cannot grant CLI eligibility or substitute for verified evidence', () => {
  const f = fixture();
  const row = f.host.find((r) => r[0] === 'creation.catalog');
  row[2] = 'covered';
  row[4] = f.host[0][4];
  assert.throws(() => baseline(f), /invalid CLI claim/);
  const direct = baseline(fixture()).find((r) => r.id === 'units.list');
  assert.equal(f.history.cases[f.history.methods['units.list'][0]].expectedPolicy, 'read');
  assert.equal(direct.status, 'covered');
  assert.match(direct.evidence, /formalQuery\.test/);
  assert.equal(baseline(fixture()).find((r) => r.id === 'manuscripts.metadata.get')?.status, 'gap');
  f.host[0][4] = 'src/desktop/cli/commands.ts';
  assert.throws(() => baseline(f), /missing CLI proof/);
});

test('guide coverage follows the reviewed task even for a UI-only path', () => {
  const rows = baseline(fixture());
  checkGuide(rows);
  assert.match(rows.find((r) => r.id === 'media.replay').evidence, /replay-controls/);
  assert.throws(
    () => checkGuide(rows.filter((r) => r.id !== 'media.replay')),
    /unknown guide task/,
  );
});
