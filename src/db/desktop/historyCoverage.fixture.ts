import { assetBytesHash } from './projectAssetFiles';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, vi } from 'vitest';
import {
  closeDesktopSession,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';
import { captureCoverage } from './historyCoverage.cases';
import * as history from './sessionHistory';
import type { Unit } from './units';
import type { AssetSnapshot } from './projectAssets';
import { callDesktopFixture } from '../../test/desktopLayerFixture';
import { declareFixtureRoles } from '../../test/desktopConfiguredFixture';
import type { ProjectIdentity } from './projectIdentity';
import type { MetadataSnapshot } from './metadataSnapshot';

const roots: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  resetDesktopSessions();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

export function tempFolder(prefix: string) {
  const folder = mkdtempSync(join(tmpdir(), prefix));
  roots.push(folder);
  return folder;
}

export function fixture() {
  const folder = tempFolder('jieyu-history-coverage-');
  writeFileSync(join(folder, 'audio.wav'), '');
  let { sessionId } = openDesktopSession(folder, [folder]);
  const call = <T = unknown>(method: string, input: unknown = {}) =>
    callDesktopFixture(sessionId, method, input) as T;
  const media = call<{ id: string }>('media.create', {
    relpath: 'audio.wav',
    sha256: assetBytesHash(Buffer.alloc(0)),
    duration: 2,
  });
  const project = call<ProjectIdentity>('project.get');
  declareFixtureRoles(requireDesktopSession(sessionId).db);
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
      title: 'Existing project edit',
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
  const histories = () => ({
    [projectScope]: state(projectScope),
    [a.scope]: state(a.scope),
    [b.scope]: state(b.scope),
    [c.scope]: state(c.scope),
  });
  const snapshot = () =>
    captureCoverage(
      requireDesktopSession(sessionId).db,
      call<Unit>('units.get', { id: a.unit.id }).skipProcessing,
      histories(),
    );
  const input = { unitId: a.unit.id, skip: true, operationId: 'coverage-skip' };
  const expected = { value: true, scopes: [a.scope], kind: 'skip', operationId: input.operationId };
  return {
    call,
    folder,
    projectScope,
    media,
    a,
    b,
    c,
    state,
    request,
    histories,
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

export function linkSharedAsset(f: ReturnType<typeof fixture>) {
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
  return { assetId, get };
}
