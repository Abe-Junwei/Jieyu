import { checkDelivery } from './cli-delivery.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { baseline, summarize, report } from './cli-baseline.mjs';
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
    total: 227,
    covered: 97,
    gap: 118,
    restricted: 12,
    excluded: 148,
    planned: 32,
    rate: '42.73%',
  });
  assert.equal(summarize(gui).total, 221);
  assert.equal(summarize(gui).covered, 91);
  assert.equal(summarize([]).rate, '—');
  const status = (id) => rows.find((r) => r.id === id)?.status;
  for (const task of [
    'layers.listLaneLocks',
    'units.previewFrameEdges',
    'manuscripts.readSourceAlignment',
    'layers.previewConversion',
    'units.setSkipProcessing',
    'units.setManySkipProcessing',
    'units.setCertainty',
    'units.record.update',
    'units.language.mark',
    'units.clearSourceRangeReview',
    'project.metadata.update#membership/general',
    'manuscripts.metadata.update#title',
    'layers.metadata.update',
    'orthographies.create',
    'orthographies.update',
    'bridges.create',
    'bridges.update',
    'assets.link',
    'assets.patch#languages',
    'assets.reminder',
    'assets.patch#shared',
    'assets.patch#roster',
    'notes.editUnits#batch',
    'notes.editUnits#batch/body',
    'notes.editUnits#batch/bodies',
    'notes.editUnits#update',
    'layers.create',
    'layers.setHosts',
    'layers.clearHosts',
    'layers.place',
    'layers.replaceLaneLocks',
    'layers.clearLaneLocks',
    'points.create',
    'points.move',
    'points.updateLabel',
    'notes.create',
    'notes.update',
    'naming.edit#create',
    'naming.edit#update',
    'layers.rename',
    'participants.save#create',

    'center.recycle',
    'center.backups',
    'recent.list',
    'map.basemapSummary',
    'map.providerSummary',
  ])
    assert.equal(status(task), 'covered');
  assert.equal(status('participants.save#create/consent'), 'restricted');
  assert.equal(status('participants.save#localProof'), 'gap');
  assert.equal(status('creation.catalog'), 'covered');
  assert.equal(status('workspace.filterSegments'), 'covered');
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
  const row = f.host.find((r) => r[0] === 'creation.inspect');
  row[2] = 'covered';
  row[4] = f.host[0][4];
  assert.throws(() => baseline(f), /invalid CLI claim/);
  const direct = baseline(fixture()).find((r) => r.id === 'units.list');
  assert.equal(f.history.cases[f.history.methods['units.list'][0]].expectedPolicy, 'read');
  assert.equal(direct.status, 'covered');
  assert.match(direct.evidence, /formalQuery\.test/);
  for (const id of [
    'project.get',
    'project.metadata.get',
    'manuscripts.metadata.get',
    'layers.metadata.get',
    'units.record.get',
  ]) {
    const row = baseline(fixture()).find((r) => r.id === id);
    assert.equal(row?.status, 'covered');
    assert.match(row.evidence, /detailQuery.test.ts/);
  }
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

test('defer only the reviewed module results, including shared notes and host actions', () => {
  const rows = baseline(fixture());
  const status = (id) => rows.find((row) => row.id === id)?.status;
  for (const id of [
    'analysis.apply',
    'notes.list/token',
    'notes.create/node',
    'notes.create/morpheme',
    'lexicon.saveEntry#new',
    'attachments.read',
    'workspace.findLexemes',
    'workspace.downloadAttachment',
    'corpus.query',
    'workspace.locateHit',
  ])
    assert.equal(status(id), 'planned', id);
  for (const id of ['notes.delete', 'recordings.attach', 'media.frameStep'])
    assert.equal(status(id), 'gap', id);
  for (const id of [
    'assets.catalog',
    'assets.get',
    'assets.manuscriptAttachments',
    'assets.reminders',
    'assets.targets',
    'assets.uses',
    'participants.detail',
    'participants.directory',
    'customFields.listDefinitions',
    'customFields.searchReferences',
    'fieldwork.read',
  ]) {
    assert.equal(status(id), 'covered', id);
    assert.match(rows.find((r) => r.id === id).evidence, /filteredQuery.test.ts/);
  }
  for (const id of [
    'catalog.getLanguage#existing',
    'catalog.listLanguages',
    'orthographies.list',
    'bridges.list',
    'metadata.languageUses',
    'metadata.languageRemoval',
    'layers.listLanguageMembers',
    'layers.listLinks',
    'layers.conversionOptions',
    'units.language.get',
  ]) {
    assert.equal(status(id), 'covered', id);
    assert.match(rows.find((r) => r.id === id).evidence, /languageQuery.test.ts/);
  }
  for (const id of [
    'notes.list',
    'points.list',
    'media.list',
    'recordings.list',
    'recordings.listTargets',
    'recordings.planTranscription',
    'notes.list/body',
  ]) {
    assert.equal(status(id), 'covered', id);
    assert.match(rows.find((r) => r.id === id).evidence, /mediaQuery.test.ts/);
  }
  for (const id of [
    'material.options',
    'naming.list',
    'naming.preview',
    'naming.previewManuscript',
    'project.overview',
  ]) {
    assert.equal(status(id), 'covered', id);
    assert.match(rows.find((r) => r.id === id).evidence, /presetQuery.test.ts/);
  }
  const planned = rows.filter((row) => row.status === 'planned');
  assert.deepEqual(
    [2, 3, 4].map(
      (n) => planned.filter((row) => row.evidence.startsWith('切片 ' + n + ' ')).length,
    ),
    [15, 15, 2],
  );
  assert.equal(summarize(planned).total, 0);
  assert.equal(summarize(planned).rate, '—');
  assert.equal(rows.length, 407);
  assert.equal(summarize(rows.filter((row) => row.domain !== 'cli')).rate, '41.18%');
  const md = report(rows);
  assert.ok(!md.split('#### 普通缺口')[1].split('####')[0].includes('|lexicon.'));
  assert.match(md, /待随模块交付/);
});
test('new module outcomes need a delivery decision and cannot hide verified tasks', () => {
  const f = fixture();
  assert.throws(
    () =>
      baseline({
        ...f,
        decisions: outcomes.replace(
          'manuscripts.list 列项目文稿',
          'slice2\nmanuscripts.list 列项目文稿',
        ),
      }),
    /missing P3 evidence/,
  );
  assert.throws(
    () => baseline({ ...f, decisions: outcomes.replace('slice2\n', 'slice99\n') }),
    /unclassified/,
  );
  const host = structuredClone(f.host);
  host.find((r) => r[0] === 'cli.inspect')[2] = 'slice3';
  assert.throws(() => baseline({ ...f, host }), /invalid CLI claim/);
});

test('the committed matrix matches current totals, task IDs and delivery sections', () => {
  const design = readFileSync('docs/execution/specs/desktop-cli-contract-access/design.md', 'utf8');
  const matrix = design.split('<!-- cli-audit:start -->')[1].split('### 领域汇总')[0];
  // Ignore volatile source line numbers. Full code evidence is checked by audit-desktop-cli.
  function delivery(text) {
    let tasks = false;
    return text.split(/\r?\n/).flatMap((line) => {
      if (line.startsWith('#### ')) {
        tasks = true;
        return [line];
      }
      if (!line.startsWith('|')) return [];
      return [tasks ? line.split('|').slice(1, 3).join('|') : line];
    });
  }
  assert.deepEqual(delivery(matrix), delivery(report(baseline(fixture()))));
});

test('a delivered result enters the denominator even if its CLI is missing', () => {
  const f = fixture();
  f.host.find((row) => row[0] === 'workspace.locateHit')[2] = 'gap';
  const result = summarize(baseline(f));
  assert.equal(result.total, 228);
  assert.equal(result.covered, 97);
  assert.equal(result.gap, 119);
  assert.equal(result.planned, 31);
  assert.throws(() => summarize([{ status: 'unknown' }]), /unclassified delivery status/);
});

test('delivery compares identities, including shared branches and protected outcomes', () => {
  const rows = baseline(fixture());
  const design = '<!-- cli-audit:start -->\n' + report(rows) + '\n### 领域汇总';
  const replace = (id, status) => rows.map((r) => (r.id === id ? { ...r, status } : r));
  checkDelivery(design, rows);
  checkDelivery(design, replace('assets.unlink', 'covered'));
  const swap = replace('assets.unlink', 'covered').map((r) =>
    r.id === 'notes.list/body' ? { ...r, status: 'gap' } : r,
  );
  assert.throws(() => checkDelivery(design, swap), /notes.list\/body/);
  assert.throws(
    () => checkDelivery(design, replace('session.discardClose', 'excluded')),
    /session.discardClose/,
  );
  assert.throws(() => checkDelivery(design, replace('workspace.locateHit', 'gap')), /new gap/);
  assert.throws(
    () =>
      checkDelivery(
        design,
        rows.filter((r) => r.id !== 'assets.patch#roster'),
      ),
    /missing/,
  );
  assert.throws(() => checkDelivery('', rows), /missing CLI baseline/);
});
