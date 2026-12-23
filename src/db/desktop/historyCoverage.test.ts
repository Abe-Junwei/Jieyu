import { coverageScenarios as shortCode } from './historyCoverage.shortCode';
import { coverageScenarios as fieldwork } from './historyCoverage.fieldwork';
import { coverageScenarios as participants } from './historyCoverage.participants';
import { readAssetCapture } from './assetCapture';
import { exportDesktopJyt, importDesktopJyt } from './projectExchange';
import { openProject } from './openProject';
import { coverageScenarios as manuscripts } from './historyCoverage.manuscripts';
import { coverageScenarios as catalog } from './historyCoverage.catalog';
import { coverageScenarios as contentNotes } from './historyCoverage.contentNotes';
import { coverageScenarios as delivery } from './historyCoverage.delivery';
import { coverageScenarios as runReads } from './historyCoverage.runReads';
import { coverageScenarios as runs } from './historyCoverage.runs';
import { coverageScenarios as analysis } from './historyCoverage.analysis';
import { coverageScenarios as records } from './historyCoverage.records';
import { coverageScenarios as lexicon } from './historyCoverage.lexicon';
import { coverageScenarios as fields } from './historyCoverage.fields';
import { coverageScenarios as exchange } from './historyCoverage.exchange';
import { coverageScenarios as alignment } from './historyCoverage.alignment';
import { coverageScenarios as creations } from './historyCoverage.creations';
import { coverageScenarios as media } from './historyCoverage.media';
import { coverageScenarios as recordings } from './historyCoverage.recordings';
import { coverageScenarios as speakers } from './historyCoverage.speakers';
import { coverageScenarios as notes } from './historyCoverage.notes';
import { coverageScenarios as trees } from './historyCoverage.trees';
import { coverageScenarios as times } from './historyCoverage.times';
import { coverageScenarios as previews } from './historyCoverage.previews';
import { coverageScenarios as points } from './historyCoverage.points';
import { coverageScenarios as conversionEdits } from './historyCoverage.conversion';
import { coverageScenarios as layerEdits } from './historyCoverage.layers';
import { coverageScenarios as layerQueries } from './historyCoverage.layerQueries';
import { coverageScenarios as cleanup } from './historyCoverage.cleanup';
import { coverageScenarios as repairs } from './historyCoverage.repairs';
import { coverageScenarios as links } from './historyCoverage.links';
import { coverageScenarios as assets } from './historyCoverage.assets';
import { coverageScenarios as drafts } from './historyCoverage.drafts';
import type { ProjectIdentity } from './projectIdentity';
import { coverageScenarios as controls } from './historyCoverage.controls';
import { coverageScenarios as edits } from './historyCoverage.edits';
import { fixture, linkSharedAsset, tempFolder } from './historyCoverage.fixture';
import { coverageScenarios as queries } from './historyCoverage.queries';
import { randomUUID } from 'node:crypto';
import { ProjectCenterHost } from '../../desktop/projectCenterHost';
import { RecentProjectsStore } from '../../desktop/skeleton/recentProjects';
import { assetBytesHash } from './projectAssetFiles';
import { prepareAssetCandidate } from './projectAssetCandidates';
import type { MediaTrash } from './mediaCleanup';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it, vi } from 'vitest';
import {
  callDesktopSession,
  callDesktopSessionWithVerifiedFiles,
  externallyCoordinated,
} from './desktopCall';
import {
  closeDesktopSession,
  sweepCurrentAttachments,
  desktopSessionEpoch,
  openDesktopSession,
} from './projectSession';
import * as history from './sessionHistory';
import * as processing from './unitProcessing';
import * as units from './units';
import * as textLanguage from './textLanguageWrite';
import { ensureProjectLanguage } from './catalog';
import type { AssetSnapshot } from './projectAssets';
import type { UnitTextBasis } from './unitTextIdentity';
import {
  assertSupportedPolicy,
  captureCoverage,
  expectIndependentEdit,
  historyCoverageMethods,
  runCoverageEffect,
  type VerifyCoverageEffect,
} from './historyCoverage.cases';
import manifest from '../../../scripts/desktop-history-coverage.json';
import { desktopOperations, isDesktopOperation, layerDeletePolicy } from './operationContract';
import type { Unit } from './units';
import type { readHistorySummary } from './historyJump';
function verifySkipCoverage(verify: VerifyCoverageEffect) {
  const f = fixture(),
    before = f.snapshot();
  const result = verify({
    db: f.db,
    capture: f.snapshot,
    expected: f.expected,
    sessionId: f.sessionId,
    input: f.input,
  });
  const after = f.snapshot();
  expectIndependentEdit(before, after, f.expected);
  const frameId = after.histories[f.a.scope]!.undo.at(-1)!.frameId;
  const summary = f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', {
    scopeId: f.a.scope,
  });
  expect(summary.current).toBe(frameId);
  expect(summary.rows.at(-1)).toMatchObject({ frameId, kind: 'skip', scopeIds: [f.a.scope] });
  expect(callDesktopSession(f.sessionId, 'units.setSkipProcessing', f.input)).toEqual(result);
  expect(f.snapshot()).toEqual(after);
  f.call('history.undo', f.request(f.a.scope, 'undo', 'coverage-undo'));
  expect(f.call<Unit>('units.get', { id: f.a.unit.id }).skipProcessing).toBe(false);
  expect(f.state(f.a.scope).redo.at(-1)?.frameId).toBe(frameId);
  f.call('history.redo', f.request(f.a.scope, 'redo', 'coverage-redo'));
  expect(f.call<Unit>('units.get', { id: f.a.unit.id }).skipProcessing).toBe(true);
  expect(f.state(f.a.scope).undo.at(-1)?.frameId).toBe(frameId);
  expect(f.state(f.b.scope)).toEqual(before.histories[f.b.scope]);
  const jump = (target: { kind: 'after'; frameId: string }, operationId: string) => {
    const current = f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', {
      scopeId: f.a.scope,
    });
    f.call('history.jump', {
      scopeId: f.a.scope,
      epoch: current.epoch,
      target,
      revisions: { [f.a.scope]: current.revisions[f.a.scope] },
      operationId,
    });
  };
  jump({ kind: 'after', frameId: before.histories[f.a.scope]!.undo.at(-1)!.frameId }, 'jump-back');
  expect(f.call<Unit>('units.get', { id: f.a.unit.id }).skipProcessing).toBe(false);
  jump({ kind: 'after', frameId }, 'jump-forward');
  expect(f.call<Unit>('units.get', { id: f.a.unit.id }).skipProcessing).toBe(true);
  expect(f.state(f.b.scope)).toEqual(before.histories[f.b.scope]);
  f.reopen();
  expect(f.call<Unit>('units.get', { id: f.a.unit.id }).skipProcessing).toBe(true);
  expect(f.state(f.a.scope)).toMatchObject({ undo: [], redo: [] });
}

it.each(['edit', 'undo'] as const)(
  'reads the %s endpoint through a newly opened connection',
  (endpoint) => {
    const f = fixture();
    f.call('units.setSkipProcessing', f.input);
    if (endpoint === 'undo') f.call('history.undo', f.request(f.a.scope, 'undo', 'endpoint-undo'));
    f.reopen();
    expect(f.call<Unit>('units.get', { id: f.a.unit.id }).skipProcessing).toBe(endpoint === 'edit');
  },
);

function verifyReadCoverage(verify: VerifyCoverageEffect) {
  const f = fixture(),
    before = f.snapshot();
  f.db.pragma('query_only = ON');
  try {
    verify({
      db: f.db,
      capture: f.snapshot,
      expected: { ...f.expected, value: false },
      sessionId: f.sessionId,
      input: { id: f.a.unit.id },
    });
    expect(callDesktopSession(f.sessionId, 'units.get', { id: f.a.unit.id })).toMatchObject({
      id: f.a.unit.id,
      text: 'A',
      skipProcessing: false,
    });
    expect(f.snapshot()).toEqual(before);
    expect(callDesktopSession(f.sessionId, 'units.get', { id: 'absent' })).toBeNull();
    const read = units.getUnit;
    vi.spyOn(units, 'getUnit').mockImplementationOnce((db, id) => {
      db.prepare('UPDATE units SET skip_processing=1 WHERE id=?').run(id);
      return read(db, id);
    });
    expect(() => callDesktopSession(f.sessionId, 'units.get', { id: f.a.unit.id })).toThrow(
      'readonly',
    );
    expect(f.snapshot()).toEqual(before);
  } finally {
    f.db.pragma('query_only = OFF');
  }
}

it('rejects an actual edit when a registered scenario claims it is read-only', () => {
  const f = fixture(),
    before = f.snapshot();
  expect(() =>
    runCoverageEffect('read', 'units.setSkipProcessing', {
      db: f.db,
      capture: f.snapshot,
      expected: f.expected,
      sessionId: f.sessionId,
      input: f.input,
    }),
  ).toThrow('readonly');
  expect(f.snapshot().value).toBe(false);
  expect(f.snapshot().histories).toEqual(before.histories);
  expect(f.db.pragma('query_only')).toEqual([{ query_only: 0 }]);
});

function verifyTextCoverage(verify: VerifyCoverageEffect, omitRedoRanges = false) {
  const f = fixture();
  const language = ensureProjectLanguage(f.db, {
    id: 'coverage-language',
    name: { und: 'Coverage language' },
    sourceType: 'user-custom',
  });
  f.db
    .prepare('INSERT INTO layer_languages(layer_id,language_id,sort_order) VALUES(?,?,1)')
    .run(f.a.unit.layerId, language.id);
  const basis = () => f.call<UnitTextBasis>('units.prepareTextEdit', { unitId: f.a.unit.id });
  const read = () => ({
    id: f.call<Unit>('units.get', { id: f.a.unit.id }).textId,
    text: f.call<Unit>('units.get', { id: f.a.unit.id }).text,
    ranges: f.call<textLanguage.TextLanguageState>('units.language.get', {
      unitId: f.a.unit.id,
      textLayerId: f.a.unit.layerId,
    }).ranges,
  });
  f.call('units.language.mark', {
    unitId: f.a.unit.id,
    textLayerId: f.a.unit.layerId,
    basis: basis(),
    start: 0,
    end: 1,
    languageId: language.id,
    operationId: 'text-language',
  });
  const original = read(),
    oldBasis = basis(),
    before = f.snapshot();
  const firstInput = {
    unitId: f.a.unit.id,
    text: 'BC',
    groupId: 'typing',
    operationId: 'text-first',
  };
  verify({
    db: f.db,
    capture: () => captureCoverage(f.db, read().text, f.snapshot().histories),
    expected: {
      value: 'BC',
      scopes: [f.a.scope],
      kind: 'text',
      operationId: firstInput.operationId,
    },
    sessionId: f.sessionId,
    input: { ...firstInput, draftBasis: oldBasis },
  });
  const first = f.state(f.a.scope);
  f.call('units.updateText', { ...firstInput, text: 'BCD', operationId: 'text-second' });
  const after = f.state(f.a.scope),
    changed = read();
  expect(changed.text).toBe('BCD');
  expect(changed.ranges.length).toBeGreaterThan(0);
  expect(after.undo).toHaveLength(before.histories[f.a.scope]!.undo.length + 1);
  expect(after.undo.at(-1)).toMatchObject({
    frameId: first.undo.at(-1)!.frameId,
    operationIds: ['text-first', 'text-second'],
    kind: 'text',
    scopeIds: [f.a.scope],
  });
  for (const scope of Object.keys(before.histories) as history.HistoryScope[])
    if (scope !== f.a.scope) expect(f.state(scope)).toEqual(before.histories[scope]);
  f.call('units.updateText', { ...firstInput, text: 'BCD', operationId: 'text-second' });
  expect(f.state(f.a.scope)).toEqual(after);
  f.call('history.undo', f.request(f.a.scope, 'undo', 'text-undo'));
  expect(read()).toEqual(original);
  if (omitRedoRanges) {
    const write = textLanguage.writeTextLanguageRanges;
    let calls = 0;
    vi.spyOn(textLanguage, 'writeTextLanguageRanges').mockImplementation((...args) => {
      // Skip only restoration of the saved ranges; the normal text writer still runs.
      if (++calls !== 2) write(...args);
    });
  }
  f.call('history.redo', f.request(f.a.scope, 'redo', 'text-redo'));
  expect(read(), 'text redo must restore ranges and their identities').toEqual(changed);
  expect(f.state(f.a.scope).undo.at(-1)?.frameId).toBe(first.undo.at(-1)!.frameId);
  expect(() =>
    f.call('units.updateText', {
      ...firstInput,
      text: 'stale',
      draftBasis: oldBasis,
      operationId: 'text-stale',
    }),
  ).toThrow('queued draft changed');
  expect(read()).toEqual(changed);
  f.call('units.updateText', {
    ...firstInput,
    text: 'BCDE',
    groupId: 'new-intent',
    operationId: 'text-third',
  });
  expect(f.state(f.a.scope).undo).toHaveLength(after.undo.length + 1);
  expect(f.state(f.a.scope).undo.at(-1)?.frameId).not.toBe(first.undo.at(-1)!.frameId);
  const persisted = read();
  f.reopen();
  expect(read()).toEqual(persisted);
}

function verifySharedCoverage(verify: VerifyCoverageEffect, omitParticipant = false) {
  const f = fixture();
  const { assetId, get } = linkSharedAsset(f);
  const { projectScope } = f;
  const scopes = [projectScope, f.a.scope, f.b.scope];
  const business = () => ({
    name: get().asset.display_name,
    captureTime: get().capture?.capturePeriod?.start.time ?? null,
    links: get().links.map((link) => ({
      id: link.id,
      manuscriptId: link.manuscript_id,
      lexemeId: link.lexeme_id,
    })),
  });
  const snapshot = () => captureCoverage(f.db, business(), f.snapshot().histories);
  const before = snapshot();
  const input = {
    assetId,
    assetExpectedRevision: get().asset.metadata_revision,
    assetExpectedGeneration: get().asset.lifecycle_generation,
    patch: { displayName: 'Shared rename', capturePeriod: { startTime: '09:30' } },
    operationId: 'shared-rename',
  };
  if (omitParticipant) {
    const remember = history.rememberHistoryFrame;
    vi.spyOn(history, 'rememberHistoryFrame').mockImplementationOnce(
      (sessionId, edit, participants, options) =>
        remember(
          sessionId,
          edit,
          participants.filter((scope) => scope !== f.b.scope),
          options,
        ),
    );
  }
  verify({
    db: f.db,
    capture: snapshot,
    expected: {
      value: { ...before.value, name: 'Shared rename', captureTime: '09:30' },
      scopes,
      kind: 'projectAsset',
      operationId: input.operationId,
    },
    sessionId: f.sessionId,
    input,
  });
  const after = snapshot();
  expectIndependentEdit(before, after, {
    value: { ...before.value, name: 'Shared rename', captureTime: '09:30' },
    scopes,
    kind: 'projectAsset',
    operationId: input.operationId,
  });
  f.call('assets.patch', input);
  expect(snapshot()).toEqual(after);
  const copy = tempFolder('shared-capture-');
  importDesktopJyt(copy, exportDesktopJyt(f.db));
  const restored = openProject(copy);
  try {
    expect(readAssetCapture(restored.db, assetId)).toEqual(get().capture);
    expect(
      restored.db.prepare('SELECT metadata_revision FROM project_assets WHERE id=?').get(assetId),
    ).toEqual({ metadata_revision: get().asset.metadata_revision });
  } finally {
    restored.close();
  }
  const frameId = f.state(projectScope).undo.at(-1)!.frameId;
  f.call('units.setSkipProcessing', {
    unitId: f.c.unit.id,
    skip: true,
    operationId: 'unrelated-c',
  });
  const cHistory = f.state(f.c.scope);
  f.call('units.setSkipProcessing', { unitId: f.b.unit.id, skip: true, operationId: 'later-b' });
  const jump = (target: { kind: 'after'; frameId: string }, operationId: string) => {
    const summary = f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', {
      scopeId: projectScope,
    });
    return f.call('history.jump', {
      scopeId: projectScope,
      epoch: summary.epoch,
      target,
      revisions: Object.fromEntries(scopes.map((scope) => [scope, f.state(scope).revision])),
      operationId,
    });
  };
  const target = {
    kind: 'after' as const,
    frameId: before.histories[projectScope]!.undo.at(-1)!.frameId,
  };
  const blocked = snapshot();
  expect(jump(target, 'shared-blocked')).toMatchObject({ status: 'blocked', frameId });
  expect(snapshot().value).toEqual(blocked.value);
  expect(snapshot().histories).toEqual(blocked.histories);
  f.call('history.undo', f.request(f.b.scope, 'undo', 'undo-later-b'));
  expect(jump(target, 'shared-back')).toMatchObject({ status: 'committed', moved: 1 });
  expect(business()).toEqual(before.value);
  expect(jump({ kind: 'after', frameId }, 'shared-forward')).toMatchObject({
    status: 'committed',
    moved: 1,
  });
  expect(business()).toEqual(after.value);
  expect(f.state(f.c.scope)).toEqual(cHistory);
  expect(jump(target, 'shared-back-again')).toMatchObject({ moved: 1 });
  f.call('units.setSkipProcessing', { unitId: f.a.unit.id, skip: true, operationId: 'fork-a' });
  for (const scope of scopes)
    expect(f.state(scope).redo.some((frame) => frame.frameId === frameId)).toBe(false);
  const persisted = business();
  f.reopen();
  expect(business()).toEqual(persisted);
}

it('detects a text redo that omits the saved language range identities', () => {
  expect(() =>
    verifyTextCoverage(
      (effect) => runCoverageEffect('replace-on-success', 'units.updateText', effect),
      true,
    ),
  ).toThrow('text redo must restore ranges');
});
it('detects a shared rename that omits one manuscript', () => {
  expect(() =>
    verifySharedCoverage((effect) => runCoverageEffect('undoable', 'assets.patch', effect), true),
  ).toThrow('frame must name every participant');
});

const coverageScenarios = {
  ...queries,
  ...controls,
  ...assets,
  ...links,
  ...speakers,
  ...fieldwork,
  ...participants,
  ...recordings,
  ...manuscripts,
  ...catalog,
  ...lexicon,
  ...records,
  ...analysis,
  ...runs,
  ...runReads,
  ...delivery,
  ...contentNotes,
  ...fields,
  ...exchange,
  ...alignment,
  ...creations,
  ...media,
  ...notes,
  ...trees,
  ...times,
  ...previews,
  ...points,
  ...layerEdits,
  ...conversionEdits,
  ...layerQueries,
  ...cleanup,
  ...repairs,
  ...drafts,
  ...edits,
  ...shortCode,
  'units.get|existing|desktop:call': verifyReadCoverage,
  'units.setSkipProcessing|independent|desktop:call': verifySkipCoverage,
  'units.updateText|grouped|desktop:call': verifyTextCoverage,
  'assets.patch|shared|desktop:call': verifySharedCoverage,
} satisfies Record<keyof typeof manifest.cases, (verify: VerifyCoverageEffect) => void>;
const endpointCases = { ...edits, ...shortCode, ...links };
for (const key of Object.keys(endpointCases) as (keyof typeof endpointCases)[]) {
  it.each(['edit', 'undo', 'redo'] as const)(key + ' persists after %s', async (endpoint) => {
    const method = manifest.cases[key].method;
    if (!isDesktopOperation(method)) throw new Error('unknown method');
    await endpointCases[key]((effect) => runCoverageEffect('undoable', method, effect), endpoint);
  });
}
const completed = new Set<string>();
it.each(Object.keys(coverageScenarios) as (keyof typeof coverageScenarios)[])(
  'history coverage: %s',
  async (key) => {
    const entry = manifest.cases[key];
    expect(isDesktopOperation(entry.method)).toBe(true);
    if (!isDesktopOperation(entry.method)) throw new Error('unregistered desktop method');
    const method = entry.method;
    if (
      key === 'catalog.getLanguage|tile|desktop:distribution-tile' ||
      key === 'catalog.getLanguage|reverse|desktop:distribution-reverse' ||
      key === 'catalog.getLanguage|search|desktop:distribution-search'
    ) {
      expect(entry.entry).toBe('desktop:distribution-' + entry.branch);
      expect(entry.method).toBe('catalog.getLanguage');
      expect(entry.expectedPolicy).toBe('read');
    } else if (
      key === 'history.readSummary|inspect|desktop:inspect-project-close' ||
      key === 'history.readSummary|release|desktop:close-project-session'
    ) {
      expect(entry.entry).toBe(
        entry.branch === 'inspect'
          ? 'desktop:inspect-project-close'
          : 'desktop:close-project-session',
      );
      expect(entry.method).toBe('history.readSummary');
      expect(entry.expectedPolicy).toBe('read');
    } else expect(entry.entry).toBe('desktop:call');
    assertSupportedPolicy(entry);
    let checked = false;
    let attempts = 0;
    await coverageScenarios[key]((effect) => {
      expect(checked, 'one primary history effect per registered scenario').toBe(false);
      if (method === 'layers.delete') {
        const { mode } = desktopOperations[method].check(effect.input as Record<string, unknown>);
        expect(mode).toBe(entry.branch);
        expect(layerDeletePolicy[mode]).toBe(entry.expectedPolicy);
      }
      attempts++;
      const result = runCoverageEffect(entry.expectedPolicy, method, effect);
      checked = true;
      return result;
    });
    expect(checked, 'registered scenario must execute its primary history effect').toBe(true);
    if (method === 'recordings.transcribe' && entry.branch === 'write')
      expect(entry.expectedPolicy).toBe('preserve');
    else if (method !== 'layers.delete' || entry.branch !== 'purge')
      expect(desktopOperations[entry.method].undo).toBe(entry.expectedPolicy);
    expect(attempts).toBe(1);
    expect(completed.has(key)).toBe(false);
    completed.add(key);
  },
  // Each scenario includes a fresh on-disk project and its seed writes. Allow
  // for CI filesystem latency without changing the global unit-test timeout.
  15_000,
);
afterAll(() => {
  expect(Object.keys(externallyCoordinated).sort()).toEqual(
    Object.keys(manifest.coordinated).sort(),
  );
  expect(Object.keys(manifest.handlers).sort()).toEqual(Object.keys(desktopOperations).sort());
  expect(Object.keys(historyCoverageMethods).sort()).toEqual(Object.keys(desktopOperations).sort());
  expect([...completed].sort()).toEqual(Object.keys(manifest.cases).sort());
});

it('distinguishes an unchanged value and a rejected write from an effective edit', () => {
  const f = fixture();
  f.call('units.setSkipProcessing', f.input);
  const before = f.snapshot();
  f.call('units.setSkipProcessing', { ...f.input, operationId: 'unchanged' });
  const after = f.snapshot();
  expect(after.value).toBe(true);
  expect(after.histories).toEqual(before.histories);
  // A new receipt is a SQLite write, but it must not become a user-visible edit.
  expect(after.changes).toBeGreaterThan(before.changes);
  f.db.exec(
    "CREATE TRIGGER reject_receipt BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'coverage receipt failure'); END;",
  );
  const failedBefore = f.snapshot();
  expect(() =>
    f.call('units.setSkipProcessing', { ...f.input, skip: false, operationId: 'reject' }),
  ).toThrow('coverage receipt failure');
  const failedAfter = f.snapshot();
  expect(failedAfter.value).toBe(failedBefore.value);
  expect(failedAfter.histories).toEqual(failedBefore.histories);
  expect(
    f.db.prepare('SELECT 1 FROM edit_receipts WHERE operation_id=?').get('reject'),
  ).toBeUndefined();
  f.db.exec('DROP TRIGGER reject_receipt');
  f.reopen();
  expect(f.call<Unit>('units.get', { id: f.a.unit.id }).skipProcessing).toBe(true);
});

it.each(['missing frame', 'wrong manuscript', 'false no-change'] as const)(
  'rejects an effective write with %s, including after a same-ID retry',
  (fault) => {
    const f = fixture(),
      before = f.snapshot();
    const remember = history.rememberHistoryFrame;
    if (fault === 'missing frame')
      vi.spyOn(history, 'rememberHistoryFrame').mockImplementationOnce(() => {});
    if (fault === 'wrong manuscript')
      vi.spyOn(history, 'rememberHistoryFrame').mockImplementationOnce(
        (sessionId, edit, _scopes, options) => remember(sessionId, edit, [f.b.scope], options),
      );
    if (fault === 'false no-change') {
      const write = processing.setUnitsProcessing;
      vi.spyOn(processing, 'setUnitsProcessing').mockImplementationOnce((db, input) => ({
        ...write(db, input),
        undo: null,
      }));
    }
    f.call('units.setSkipProcessing', f.input);
    const after = f.snapshot();
    expect(after.value).toBe(true);
    expect(() => expectIndependentEdit(before, after, f.expected)).toThrow(
      'effective edit must register a frame',
    );
    f.call('units.setSkipProcessing', f.input);
    expect(f.snapshot()).toEqual(after);
    expect(() => expectIndependentEdit(before, f.snapshot(), f.expected)).toThrow();
  },
);

async function importAsset(f: ReturnType<typeof fixture>, name: string, bytes: string) {
  const source = join(f.folder, name + '.txt');
  writeFileSync(source, bytes);
  const candidateId = await prepareAssetCandidate(
    { sessionId: f.sessionId, epoch: desktopSessionEpoch(), ownerId: 0, folder: f.folder },
    source,
    () => true,
  );
  return f.call<AssetSnapshot>('assets.import', {
    candidateId,
    operationId: 'import-' + name,
    choice: { kind: 'new', information: { displayName: name } },
  }).asset;
}

async function centerPurge(f: ReturnType<typeof fixture>, assetId: string, trash: MediaTrash) {
  const profile = tempFolder('jieyu-center-');
  await new RecentProjectsStore(profile).remember({
    projectId: f.projectScope.slice(8),
    absolutePath: f.folder,
    displayTitle: { und: 'Coverage' },
    lastOpenedAt: new Date().toISOString(),
  });
  const host = new ProjectCenterHost(
    profile,
    async () => null,
    async () => {
      throw new Error('unexpected open');
    },
    trash,
  );
  const listed = await host.run(1, { action: 'list' });
  if (listed.status !== 'listed') throw new Error('project center unavailable');
  const project = listed.snapshot.projects[0]!;
  const item = project.deleted.find((row) => row.id === assetId)!;
  return host.run(1, {
    action: 'purge-item',
    projectKey: project.key,
    kind: 'asset',
    id: assetId,
    version: item.version,
  });
}

// Approved purge must remove only dependent frames across all entry points.
async function verifyPurge(
  route: 'manual' | 'center' | 'expiry',
  scenario: 'exclusive' | 'shared' | 'failed' | 'unknown' | 'over-delete',
) {
  const shared = scenario === 'shared';
  const failure = scenario === 'failed' || scenario === 'unknown' ? scenario : null;
  vi.useFakeTimers({ toFake: ['Date'] });
  const day = (n: number) => vi.setSystemTime(Date.UTC(2026, 0, 1 + n));
  day(0);
  const f = fixture();
  const scope = f.projectScope;
  const state = () => f.state(scope);
  const survivor = await importAsset(f, 'Other', shared ? 'target' : 'other');
  const other = () => f.call<AssetSnapshot>('assets.get', { assetId: survivor.id }).asset;
  const rename = (displayName: string) =>
    f.call('assets.patch', {
      assetId: survivor.id,
      assetExpectedRevision: other().metadata_revision,
      assetExpectedGeneration: other().lifecycle_generation,
      operationId: displayName,
      patch: { displayName },
    });
  f.call('units.setSkipProcessing', {
    unitId: f.c.unit.id,
    skip: true,
    operationId: 'unrelated-c',
  });
  f.call('history.undo', f.request(f.c.scope, 'undo', 'unrelated-c-undo'));
  const baseline = f.snapshot().histories;
  const target = await importAsset(f, 'Target', 'target');
  expect(target.file_id === survivor.file_id).toBe(shared);
  const assetId = target.id;
  const read = () => f.call<AssetSnapshot>('assets.get', { assetId });
  const input = () => ({
    assetId,
    assetExpectedRevision: read().asset.metadata_revision,
    operationId: randomUUID(),
  });
  const lifecycle = () => ({
    ...input(),
    assetExpectedGeneration: read().asset.lifecycle_generation,
  });
  for (const manuscript of [f.a, f.b])
    f.call('assets.link', {
      ...input(),
      target: { kind: 'manuscript', id: manuscript.scope.slice(11) },
    });
  const linked = state().undo.at(-1)!;
  expect(linked.scopeIds).toEqual(expect.arrayContaining([scope, f.a.scope, f.b.scope]));
  for (const { id } of read().links) {
    const link = read().links.find((row) => row.id === id)!;
    f.call('assets.unlink', { ...input(), linkId: id, linkExpectedRevision: link.revision });
  }
  f.call('assets.delete', lifecycle());
  rename('Kept undo');
  const undo = state().undo.at(-1)!;
  f.call('assets.restore', lifecycle());
  const restored = state().undo.at(-1)!;
  rename('Kept redo');
  const replay = (direction: 'undo' | 'redo') =>
    f.call('history.' + direction, f.request(scope, direction, randomUUID()));
  replay('undo');
  replay('undo');
  const redo = state().redo[0]!;
  expect(undo.operationIds).toEqual(['Kept undo']);
  expect(state().redo).toHaveLength(2);
  expect(state().redo.at(-1)).toEqual(restored);
  expect(redo.operationIds).toEqual(['Kept redo']);
  let duringTrash: ReturnType<typeof f.snapshot>['histories'] | undefined;
  const trash = vi.fn<MediaTrash>(async (file) => {
    duringTrash = f.snapshot().histories;
    if (failure === 'failed') throw new Error('trash denied');
    unlinkSync(file);
    return failure === 'unknown' ? 'unknown' : 'moved';
  });
  if (route === 'expiry') {
    day(30);
    f.call('assets.reminder', lifecycle());
    day(36);
    const early = f.snapshot().histories;
    await sweepCurrentAttachments(trash);
    expect(f.snapshot().histories).toEqual(early);
    expect(read().asset.deleted_at).not.toBeNull();
    expect(trash).not.toHaveBeenCalled();
    day(37);
  }
  const before = f.snapshot();
  expect(before.histories[f.c.scope]!.redo).toHaveLength(1);
  if (scenario === 'over-delete') {
    const remove = history.removeFrames;
    vi.spyOn(history, 'removeFrames').mockImplementation((session, ids) =>
      remove(session, ids.has(linked.frameId) ? new Set([...ids, redo.frameId]) : ids),
    );
  }
  if (route === 'manual') {
    const request = lifecycle();
    const purge = () =>
      callDesktopSessionWithVerifiedFiles(f.sessionId, 'assets.purge', request, trash);
    const result = await purge();
    expect(result).toEqual({
      assetId,
      state: failure ?? 'purged',
      fileRemoved: failure === null && !shared,
    });
    const committed = f.snapshot();
    expect(await purge()).toEqual(result);
    expect(f.snapshot()).toEqual(committed);
  } else if (route === 'center') {
    const result = centerPurge(f, assetId, trash);
    if (failure !== null) await expect(result).rejects.toThrow('asset purge ' + failure);
    else expect(await result).toEqual({ status: 'done', affectedSessionId: f.sessionId });
  } else await sweepCurrentAttachments(trash);

  expect(f.snapshot().changes).toBeGreaterThan(before.changes);
  expect(trash).toHaveBeenCalledTimes(shared ? 0 : 1);
  if (!shared) expect(duringTrash).toEqual(before.histories);
  const path = join(f.folder, 'attachments/objects', assetBytesHash(Buffer.from('target')));
  if (failure !== null) {
    expect(f.snapshot().histories).toEqual(before.histories);
    f.reopen();
    expect(read().asset.deleted_at).not.toBeNull();
    expect(f.call('assets.previewPurge', { assetId })).toMatchObject({
      canPurge: failure === 'failed',
      blocker: failure === 'failed' ? null : 'unresolved',
    });
    expect(existsSync(path)).toBe(failure === 'failed');
    return;
  }
  expect(() => read()).toThrow('missing');
  expect(existsSync(path)).toBe(shared);
  const kept = [...baseline[scope]!.undo, undo];
  expect(state().undo, 'purge must preserve unrelated undo').toEqual(kept);
  expect(state().redo, 'purge must preserve unrelated redo').toEqual([redo]);
  expect(state().revision).toBe(before.histories[scope]!.revision + 1);
  for (const manuscript of [f.a, f.b]) {
    const id = manuscript.scope;
    expect(before.histories[id]!.undo.map((frame) => frame.frameId)).toContain(linked.frameId);
    expect(f.state(id)).toEqual({
      ...baseline[id],
      revision: before.histories[id]!.revision + 1,
      redo: [],
    });
  }
  expect(f.state(f.c.scope)).toEqual(before.histories[f.c.scope]);
  f.call('history.redo', f.request(f.c.scope, 'redo', 'unrelated-c-redo'));
  expect(f.call<Unit>('units.get', { id: f.c.unit.id }).skipProcessing).toBe(true);
  const summary = f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', {
    scopeId: scope,
  });
  expect(summary.rows.map((row) => row.frameId)).toEqual(
    [...kept, redo].map((frame) => frame.frameId),
  );
  expect(summary.current).toBe(undo.frameId);
  replay('undo');
  expect(other().display_name).toBe('Other');
  replay('redo');
  expect(other().display_name).toBe('Kept undo');
  replay('redo');
  expect(other().display_name).toBe('Kept redo');
  f.reopen();
  expect(() => read()).toThrow('missing');
  expect(other().display_name).toBe('Kept redo');
  expect(f.call<Unit>('units.get', { id: f.c.unit.id }).skipProcessing).toBe(true);
  expect(existsSync(path)).toBe(shared);
  if (shared) expect(readFileSync(path, 'utf8')).toBe('target');
}

const purgeRoutes = ['manual', 'center', 'expiry'] as const;
for (const scenario of ['exclusive', 'shared', 'failed', 'unknown'] as const)
  it.each(purgeRoutes)(`purge via %s protects history: ${scenario}`, async (route) => {
    await verifyPurge(route, scenario);
  });
it.each(purgeRoutes)('detects an extra redo removed by %s purge', async (route) => {
  await expect(verifyPurge(route, 'over-delete')).rejects.toThrow(
    'purge must preserve unrelated redo',
  );
});

it('purges a closed project through the center without moving the active project stacks', async () => {
  const closed = fixture();
  const target = await importAsset(closed, 'Closed', 'closed bytes');
  closed.call('assets.delete', {
    assetId: target.id,
    assetExpectedRevision: target.metadata_revision,
    assetExpectedGeneration: target.lifecycle_generation,
    operationId: 'closed-delete',
  });
  closeDesktopSession(closed.sessionId);
  const active = fixture();
  const before = active.snapshot();
  expect(
    await centerPurge(closed, target.id, async (file) => {
      unlinkSync(file);
      return 'moved';
    }),
  ).toEqual({ status: 'done' });
  expect(active.snapshot()).toEqual(before);
  closeDesktopSession(active.sessionId);
  const reopened = openDesktopSession(closed.folder, [closed.folder]);
  expect(() =>
    callDesktopSession(reopened.sessionId, 'assets.get', { assetId: target.id }),
  ).toThrow('missing');
  expect(
    existsSync(
      join(closed.folder, 'attachments/objects', assetBytesHash(Buffer.from('closed bytes'))),
    ),
  ).toBe(false);
});

it('prepares an empty translation once and commits exactly one text step', () => {
  const f = fixture(),
    unitId = f.a.unit.id;
  const { id: textLayerId } = f.call<{ id: string }>('layers.create', {
    manuscriptId: f.a.scope.slice(11),
    key: 'tr',
    name: { und: 'Translation' },
    tierType: 'symbolic-association',
    contentType: 'translation',
    hosts: [{ hostLayerId: f.a.unit.layerId }],
  });
  const target = { unitId, textLayerId };
  const row = () =>
    f.db
      .prepare('SELECT id,body FROM unit_texts WHERE unit_id=? AND layer_id=?')
      .get(unitId, textLayerId);
  expect(row()).toBeUndefined();
  const before = f.snapshot();
  const draftBasis = f.call<UnitTextBasis>('units.prepareTextEdit', target);
  const prepared = f.snapshot();
  expect(prepared.changes).toBeGreaterThan(before.changes);
  expect(prepared.histories).toEqual(before.histories);
  expect(row()).toEqual({ id: draftBasis.baseTextId, body: '' });
  expect(f.call('units.prepareTextEdit', target)).toEqual(draftBasis);
  expect(f.snapshot()).toEqual(prepared);
  f.call('units.updateText', {
    ...target,
    draftBasis,
    text: 'Translation',
    operationId: 'first-input',
  });
  expect(f.state(f.a.scope).undo).toHaveLength(before.histories[f.a.scope]!.undo.length + 1);
  expect(() => f.call('units.putTextDraft', { ...target, ...draftBasis, rawInput: 'old' })).toThrow(
    'text draft conflicts',
  );
  expect(f.call('units.readTextDraft', target)).toBeNull();
  f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-first'));
  expect(row()).toEqual({ id: draftBasis.baseTextId, body: '' });
  f.call('history.redo', f.request(f.a.scope, 'redo', 'redo-first'));
  f.reopen();
  expect(row()).toEqual({ id: draftBasis.baseTextId, body: 'Translation' });
});

it.each(['stored', 'discarded'])(
  'keeps old history usable with %s text and time drafts',
  (mode) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    const target = { unitId };
    const basis = f.call<UnitTextBasis>('units.prepareTextEdit', target);
    const text = () => f.call('units.readTextDraft', target);
    const time = () => f.call('units.readTimeDraft', target);
    const check = () => {
      expect(f.call<Unit>('units.get', { id: unitId })).toMatchObject({ text: 'A', endMs: 1000 });
      if (mode === 'stored') {
        expect(text()).toMatchObject({ rawInput: 'typing', baseBody: 'A' });
        expect(time()).toMatchObject([
          { edge: 'end', baseMs: 999, currentMs: 1000, conflict: true },
        ]);
      } else {
        expect(text()).toBeNull();
        expect(time()).toEqual([]);
      }
    };
    const write = (method: string, input: unknown) => {
      const before = f.snapshot();
      f.call(method, input);
      const after = f.snapshot();
      expect(after.changes).toBeGreaterThan(before.changes);
      expect(after.histories).toEqual(before.histories);
    };
    write('units.putTextDraft', { unitId, ...basis, rawInput: 'typing' });
    write('units.putTimeDraft', { unitId, edge: 'end', baseMs: 999, rawInput: '1.', issue: null });
    if (mode === 'discarded') {
      write('units.discardTextDraft', target);
      write('units.discardTimeDraft', { unitId, edge: 'end' });
    }
    check();
    f.call('history.redo', f.request(f.b.scope, 'redo', 'redo-b'));
    expect(f.call<Unit>('units.get', { id: f.b.unit.id }).skipProcessing).toBe(true);
    f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-project'));
    expect(f.call<ProjectIdentity>('project.get').title).not.toEqual({
      und: 'Existing project edit',
    });
    check();
    f.reopen();
    check();
  },
);
