import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, expect, it, vi } from 'vitest';
import { callDesktopFixture } from '../../test/desktopLayerFixture';
import { declareFixtureRoles } from '../../test/desktopConfiguredFixture';
import { callDesktopSession, externallyCoordinated } from './desktopCall';
import {
  closeDesktopSession,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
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
import { desktopOperations, isDesktopOperation } from './operationContract';
import type { Unit } from './units';
import type { readHistorySummary } from './historyJump';
import type { ProjectIdentity } from './projectIdentity';
import type { MetadataSnapshot } from './metadataSnapshot';

const roots: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  resetDesktopSessions();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function fixture() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-history-coverage-'));
  roots.push(folder);
  writeFileSync(join(folder, 'audio.wav'), '');
  let { sessionId } = openDesktopSession(folder, [folder]);
  const call = <T = unknown>(method: string, input: unknown = {}) =>
    callDesktopFixture(sessionId, method, input) as T;
  const media = call<{ id: string }>('media.create', {
    relpath: 'audio.wav',
    sha256: 'aa',
    duration: 2,
  });
  const project = call<ProjectIdentity>('project.get');
  const make = (title: string) => {
    const manuscript = call<{ id: string }>('manuscripts.create', {
      title: { und: title },
      mediaId: media.id,
    });
    const layer = call<{ id: string }>('layers.create', {
      manuscriptId: manuscript.id,
      key: 'tx',
      name: { und: 'Text' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const unit = call<Unit>('units.create', {
      layerId: layer.id,
      startMs: 0,
      endMs: 1000,
      text: title,
    });
    return { unit, scope: history.manuscriptScope(manuscript.id) };
  };
  const a = make('A'),
    b = make('B'),
    c = make('C');
  declareFixtureRoles(requireDesktopSession(sessionId).db);
  const metadata = call<MetadataSnapshot>('project.metadata.get', { id: project.id });
  call('project.metadata.update', {
    id: project.id,
    expectedRevision: metadata.revision,
    operationId: 'seed-project',
    patch: {
      title: { und: 'Existing project edit' },
      objectLanguages: metadata.objectLanguages,
      workingLanguages: metadata.workingLanguages,
      newLanguages: [],
    },
  });
  const projectScope: history.HistoryScope = `project/${project.id}`;
  const state = (scopeId: history.HistoryScope) =>
    call<ReturnType<typeof history.historyState>>('history.state', { scopeId });
  const request = (
    scopeId: history.HistoryScope,
    direction: 'undo' | 'redo',
    operationId: string,
  ) => {
    const current = state(scopeId),
      frame = current[direction].at(-1)!;
    return {
      scopeId,
      frameId: frame.frameId,
      operationId,
      revisions: Object.fromEntries(frame.scopeIds.map((scope) => [scope, state(scope).revision])),
    };
  };
  // Preserve a real redo branch in B, so accidental session-wide changes cannot hide in empty stacks.
  call('units.setSkipProcessing', { unitId: b.unit.id, skip: true, operationId: 'seed-b' });
  call('history.undo', request(b.scope, 'undo', 'seed-b-undo'));
  const snapshot = () =>
    captureCoverage(
      requireDesktopSession(sessionId).db,
      call<Unit>('units.get', { id: a.unit.id }).skipProcessing,
      {
        [projectScope]: state(projectScope),
        [a.scope]: state(a.scope),
        [b.scope]: state(b.scope),
        [c.scope]: state(c.scope),
      },
    );
  const input = { unitId: a.unit.id, skip: true, operationId: 'coverage-skip' };
  const expected = { value: true, scopes: [a.scope], kind: 'skip', operationId: input.operationId };
  return {
    call,
    a,
    b,
    c,
    state,
    request,
    snapshot,
    input,
    expected,
    get sessionId() {
      return sessionId;
    },
    get db() {
      return requireDesktopSession(sessionId).db;
    },
    reopen() {
      closeDesktopSession(sessionId);
      sessionId = openDesktopSession(folder, [folder]).sessionId;
    },
  };
}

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
  f.call('lexicon.saveEntry', {
    id: 'coverage-entry',
    entry: { headword: 'coverage', senses: [] },
  });
  f.call('attachments.publish', {
    lexemeId: 'coverage-entry',
    displayName: 'Coverage attachment',
    kind: 'document',
    mimeType: 'text/plain',
    bytes: Buffer.from('coverage bytes'),
    operationId: 'coverage-attachment',
  });
  const { id: assetId } = f.db
    .prepare('SELECT id FROM project_assets WHERE display_name=?')
    .get('Coverage attachment') as { id: string };
  const get = () => f.call<AssetSnapshot>('assets.get', { assetId });
  for (const scope of [f.a.scope, f.b.scope])
    f.call('assets.link', {
      assetId,
      assetExpectedRevision: get().asset.metadata_revision,
      target: { kind: 'manuscript', id: scope.slice(11) },
      operationId: `link-${scope}`,
    });
  const projectScope = Object.keys(f.snapshot().histories).find((scope) =>
    scope.startsWith('project/'),
  ) as history.HistoryScope;
  const scopes = [projectScope, f.a.scope, f.b.scope];
  const business = () => ({
    name: get().asset.display_name,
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
    patch: { displayName: 'Shared rename' },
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
      value: { ...before.value, name: 'Shared rename' },
      scopes,
      kind: 'projectAsset',
      operationId: input.operationId,
    },
    sessionId: f.sessionId,
    input,
  });
  const after = snapshot();
  expectIndependentEdit(before, after, {
    value: { ...before.value, name: 'Shared rename' },
    scopes,
    kind: 'projectAsset',
    operationId: input.operationId,
  });
  f.call('assets.patch', input);
  expect(snapshot()).toEqual(after);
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
  'units.get|existing|desktop:call': verifyReadCoverage,
  'units.setSkipProcessing|independent|desktop:call': verifySkipCoverage,
  'units.updateText|grouped|desktop:call': verifyTextCoverage,
  'assets.patch|shared|desktop:call': verifySharedCoverage,
} satisfies Record<keyof typeof manifest.cases, (verify: VerifyCoverageEffect) => void>;
const completed = new Set<string>();
it.each(Object.keys(coverageScenarios) as (keyof typeof coverageScenarios)[])(
  'history coverage: %s',
  (key) => {
    const entry = manifest.cases[key];
    expect(isDesktopOperation(entry.method)).toBe(true);
    if (!isDesktopOperation(entry.method)) throw new Error('unregistered desktop method');
    const method = entry.method;
    expect(desktopOperations[entry.method].undo).toBe(entry.expectedPolicy);
    expect(entry.entry).toBe('desktop:call');
    assertSupportedPolicy(entry);
    let checked = false;
    let attempts = 0;
    coverageScenarios[key]((effect) => {
      expect(checked, 'one primary history effect per registered scenario').toBe(false);
      attempts++;
      const result = runCoverageEffect(entry.expectedPolicy, method, effect);
      checked = true;
      return result;
    });
    expect(checked, 'registered scenario must execute its primary history effect').toBe(true);
    expect(attempts).toBe(1);
    expect(completed.has(key)).toBe(false);
    completed.add(key);
  },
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
