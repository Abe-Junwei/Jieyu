import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { releaseAllProjectLocks } from '../../desktop/skeleton/projectLock';
import { callDesktopFixture as callDesktopSession } from '../../test/desktopLayerFixture';
import { openDesktopFixture as openProject } from '../../test/desktopLayerFixture';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';

const roots: string[] = [];
const T = '2026-10-26T00:00:00.000Z';

function folder(): string {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-segment-'));
  roots.push(root);
  return root;
}

afterEach(() => {
  resetDesktopSessions();
  releaseAllProjectLocks();
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots.length = 0;
});

describe('segmentUnitWords', () => {
  it('splits a unit on whitespace once and reads the same words after reopen', () => {
    const dir = folder();
    const project = openProject(dir);
    project.db
      .prepare(
        'INSERT INTO media (id, relpath, sha256, filename, duration, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run('m1', 'a.wav', 'aa', 'a.wav', 3, T);
    const manuscript = project.manuscripts.create({ title: { und: '文稿' }, mediaId: 'm1' });
    const layer = project.layers.create({
      manuscriptId: manuscript.id,
      key: 'tx',
      name: { zh: '转写' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const unit = project.units.create({
      layerId: layer.id,
      startMs: 0,
      endMs: 1,
      text: 'alpha  beta',
    });
    project.close();

    const session = openDesktopSession(dir, [dir]);
    const first = callDesktopSession(session.sessionId, 'analysis.segmentWords', {
      unitId: unit.id,
    }) as { id: string; form: string }[];
    expect(first.map((word) => word.form)).toEqual(['alpha', 'beta']);
    const generation = (
      callDesktopSession(session.sessionId, 'analysis.readState', { unitId: unit.id }) as {
        analysisGeneration: number;
      }
    ).analysisGeneration;
    expect(
      callDesktopSession(session.sessionId, 'analysis.segmentWords', { unitId: unit.id }),
    ).toEqual(first);
    expect(
      callDesktopSession(session.sessionId, 'analysis.readState', { unitId: unit.id }),
    ).toMatchObject({ analysisGeneration: generation });
    expect(callDesktopSession(session.sessionId, 'units.get', { id: unit.id })).toMatchObject({
      text: 'alpha  beta',
    });
    resetDesktopSessions();

    const reopened = openDesktopSession(dir, [dir]);
    expect(
      callDesktopSession(reopened.sessionId, 'analysis.listWords', { unitId: unit.id }),
    ).toEqual(first);
    resetDesktopSessions();
  });

  it('splits hyphenated words into morphemes once and reads them after reopen', () => {
    const dir = folder();
    const project = openProject(dir);
    project.db
      .prepare(
        'INSERT INTO media (id, relpath, sha256, filename, duration, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run('m1', 'a.wav', 'aa', 'a.wav', 3, T);
    const manuscript = project.manuscripts.create({ title: { und: '文稿' }, mediaId: 'm1' });
    const layer = project.layers.create({
      manuscriptId: manuscript.id,
      key: 'tx',
      name: { zh: '转写' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const unit = project.units.create({
      layerId: layer.id,
      startMs: 0,
      endMs: 1,
      text: 'ka-ra na',
    });
    project.close();

    const session = openDesktopSession(dir, [dir]);
    callDesktopSession(session.sessionId, 'analysis.segmentWords', { unitId: unit.id });
    const morphemes = callDesktopSession(session.sessionId, 'analysis.segmentMorphemes', {
      unitId: unit.id,
    }) as { id: string; tokenId: string; form: string }[];
    expect(morphemes.map((item) => item.form)).toEqual(['ka', 'ra']);
    const generation = (
      callDesktopSession(session.sessionId, 'analysis.readState', { unitId: unit.id }) as {
        analysisGeneration: number;
      }
    ).analysisGeneration;
    expect(
      callDesktopSession(session.sessionId, 'analysis.segmentMorphemes', { unitId: unit.id }),
    ).toEqual(morphemes);
    expect(
      callDesktopSession(session.sessionId, 'analysis.readState', { unitId: unit.id }),
    ).toMatchObject({ analysisGeneration: generation });
    expect(callDesktopSession(session.sessionId, 'units.get', { id: unit.id })).toMatchObject({
      text: 'ka-ra na',
    });
    resetDesktopSessions();

    const reopened = openDesktopSession(dir, [dir]);
    expect(
      callDesktopSession(reopened.sessionId, 'analysis.listMorphemes', { unitId: unit.id }),
    ).toEqual(morphemes);
    resetDesktopSessions();
  });

  it('rolls the graph back when a word projection insert fails', () => {
    const dir = folder();
    writeFileSync(join(dir, 'a.wav'), '');
    const session = openDesktopSession(dir, [dir]);
    const media = callDesktopSession(session.sessionId, 'media.create', {
      relpath: 'a.wav',
      sha256: 'aa',
      duration: 4,
    }) as { id: string };
    const manuscript = callDesktopSession(session.sessionId, 'manuscripts.create', {
      mediaId: media.id,
      title: { und: 'M' },
    }) as { id: string };
    const layer = callDesktopSession(session.sessionId, 'layers.create', {
      manuscriptId: manuscript.id,
      key: 'tx',
      name: { und: 'T' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    }) as { id: string };
    const unit = callDesktopSession(session.sessionId, 'units.create', {
      layerId: layer.id,
      startMs: 0,
      endMs: 2,
      text: 'word',
    }) as { id: string };
    requireDesktopSession(session.sessionId).db.exec(
      "CREATE TEMP TRIGGER audit_fail_token BEFORE INSERT ON tokens BEGIN SELECT RAISE(ABORT, 'audit injected token failure'); END",
    );
    expect(() =>
      callDesktopSession(session.sessionId, 'analysis.segmentWords', { unitId: unit.id }),
    ).toThrow('audit injected token failure');
    callDesktopSession(session.sessionId, 'reopen', {});
    expect(
      callDesktopSession(session.sessionId, 'analysis.readState', { unitId: unit.id }),
    ).toMatchObject({
      graph: null,
      analysisGeneration: 0,
      graphFingerprint: '',
    });
  });
});
