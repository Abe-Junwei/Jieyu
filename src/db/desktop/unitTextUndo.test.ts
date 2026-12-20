import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { callDesktopFixture as callDesktopSession } from '../../test/desktopLayerFixture';
import { openDesktopFixture as openProject } from '../../test/desktopLayerFixture';
import {
  closeDesktopSession,
  openDesktopSession,
  reopenDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';
import { DESKTOP_PROJECT_USER_VERSION } from './schema';
import { undoSessionEdit } from './sessionEdit';
import { updateUnitText } from './units';

const roots: string[] = [];

function folder(): string {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-unit-text-undo-'));
  roots.push(root);
  writeFileSync(join(root, 'a.wav'), '');
  return root;
}

afterEach(() => {
  resetDesktopSessions();
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots.length = 0;
});

function textOf(sessionId: string, unitId: string): string {
  return (callDesktopSession(sessionId, 'units.get', { id: unitId }) as { text: string }).text;
}

describe('session unit text undo', () => {
  it('retimes a manuscript and supports undo and redo', () => {
    const dir = folder();
    const session = openDesktopSession(dir, [dir]);
    const unitId = seed(session.sessionId);

    expect(
      callDesktopSession(session.sessionId, 'manuscripts.retime', {
        manuscriptId: manuscriptId(session.sessionId, unitId),
        offsetMs: 100,
        scale: 2,
      }),
    ).toEqual({ count: 1 });
    expect(callDesktopSession(session.sessionId, 'units.get', { id: unitId })).toMatchObject({
      startMs: 100,
      endMs: 2100,
    });

    callDesktopSession(session.sessionId, 'units.undo', {});
    expect(callDesktopSession(session.sessionId, 'units.get', { id: unitId })).toMatchObject({
      startMs: 0,
      endMs: 1000,
    });

    callDesktopSession(session.sessionId, 'units.redo', {});
    expect(callDesktopSession(session.sessionId, 'units.get', { id: unitId })).toMatchObject({
      startMs: 100,
      endMs: 2100,
    });
  });

  it('undoes text writes, then segment and layer creation, until the stack is empty', () => {
    const dir = folder();
    const session = openDesktopSession(dir, [dir]);
    const unitId = seed(session.sessionId);
    callDesktopSession(session.sessionId, 'units.updateText', { unitId, text: 'ta' });
    callDesktopSession(session.sessionId, 'units.updateText', { unitId, text: 'za' });
    expect(callDesktopSession(session.sessionId, 'units.undoText', {})).toMatchObject({
      text: 'ta',
    });
    expect(callDesktopSession(session.sessionId, 'units.undoText', {})).toMatchObject({
      text: 'ka',
    });
    expect(callDesktopSession(session.sessionId, 'units.undo', {})).toMatchObject({ id: unitId });
    expect(callDesktopSession(session.sessionId, 'units.get', { id: unitId })).toBeNull();
    expect(callDesktopSession(session.sessionId, 'units.undo', {})).toEqual([]);
    expect(callDesktopSession(session.sessionId, 'manuscripts.list', {})).toHaveLength(1);
    expect(callDesktopSession(session.sessionId, 'units.undo', {})).toEqual([]);
    expect(callDesktopSession(session.sessionId, 'manuscripts.list', {})).toEqual([]);
    expect(() => callDesktopSession(session.sessionId, 'units.undo', {})).toThrow(
      'unit text undo is empty',
    );
  });

  it('keeps the record across a reread and drops it after another write, a closed session, or a stale row', () => {
    const dir = folder();
    const session = openDesktopSession(dir, [dir]);
    const unitId = seed(session.sessionId);
    const right = callDesktopSession(session.sessionId, 'units.create', {
      layerId: layerId(session.sessionId, unitId),
      startMs: 1000,
      endMs: 2000,
      text: '后',
    }) as { id: string };
    callDesktopSession(session.sessionId, 'units.updateText', { unitId, text: 'ta' });
    callDesktopSession(session.sessionId, 'units.list', {
      layerId: layerId(session.sessionId, unitId),
    });
    const generation = manuscriptGeneration(session.sessionId, unitId);
    callDesktopSession(session.sessionId, 'units.updateText', { unitId, text: 'ta' });
    expect(manuscriptGeneration(session.sessionId, unitId)).toBe(generation);
    expect(callDesktopSession(session.sessionId, 'units.undoText', {})).toMatchObject({
      text: 'ka',
    });

    callDesktopSession(session.sessionId, 'units.updateText', { unitId, text: 'ta' });
    callDesktopSession(session.sessionId, 'units.updateBoundary', {
      leftId: unitId,
      rightId: right.id,
      time: 400,
    });
    expect(() => callDesktopSession(session.sessionId, 'units.undoText', {})).toThrow(
      'unit text undo is empty',
    );
    expect(textOf(session.sessionId, unitId)).toBe('ta');

    callDesktopSession(session.sessionId, 'units.updateText', { unitId, text: 'za' });
    updateUnitText(requireDesktopSession(session.sessionId).db, { unitId, text: 'qi' });
    expect(() => callDesktopSession(session.sessionId, 'units.undoText', {})).toThrow(
      'unit text undo is stale',
    );
    expect(textOf(session.sessionId, unitId)).toBe('qi');
    expect(() => callDesktopSession(session.sessionId, 'units.undoText', {})).toThrow(
      'unit text undo is stale',
    );
    expect(callDesktopSession(session.sessionId, 'units.dropUndo', {})).toEqual({
      dropped: true,
    });
    expect(textOf(session.sessionId, unitId)).toBe('qi');
    expect(() => callDesktopSession(session.sessionId, 'units.undoText', {})).toThrow(
      'unit text undo is empty',
    );

    callDesktopSession(session.sessionId, 'units.updateText', { unitId, text: 'ta' });
    closeDesktopSession(session.sessionId);
    const again = openDesktopSession(dir, [dir]);
    expect(() => callDesktopSession(again.sessionId, 'units.undoText', {})).toThrow(
      'unit text undo is empty',
    );
    expect(textOf(again.sessionId, unitId)).toBe('ta');
  });

  it('keeps the step across a project read, failed text write and refused layer create', () => {
    const dir = folder();
    const session = openDesktopSession(dir, [dir]);
    const unitId = seed(session.sessionId);
    callDesktopSession(session.sessionId, 'units.updateText', { unitId, text: 'ta' });
    callDesktopSession(session.sessionId, 'project.get', {});
    expect(() =>
      callDesktopSession(session.sessionId, 'units.updateText', { unitId: 'missing', text: 'no' }),
    ).toThrow('unit is missing');
    expect(callDesktopSession(session.sessionId, 'units.undoText', {})).toMatchObject({
      text: 'ka',
    });

    callDesktopSession(session.sessionId, 'units.updateText', { unitId, text: 'ta' });
    expect(() => callDesktopSession(session.sessionId, 'layers.create', { extra: 1 })).toThrow(
      'desktop call field extra is not supported',
    );
    expect(callDesktopSession(session.sessionId, 'units.undoText', {})).toMatchObject({
      text: 'ka',
    });
  });

  it('still undoes after a successful reopen', () => {
    const dir = folder();
    const session = openDesktopSession(dir, [dir]);
    const unitId = seed(session.sessionId);
    callDesktopSession(session.sessionId, 'units.updateText', { unitId, text: 'ta' });
    reopenDesktopSession(session.sessionId);
    expect(callDesktopSession(session.sessionId, 'units.undoText', {})).toMatchObject({
      text: 'ka',
    });
  });

  it('drops the undo slot when reopen fails, before another session opens', () => {
    const dir = folder();
    const session = openDesktopSession(dir, [dir]);
    const unitId = seed(session.sessionId);
    callDesktopSession(session.sessionId, 'units.updateText', { unitId, text: 'ta' });
    const copyDir = folder();
    copyFileSync(join(dir, 'project.sqlite'), join(copyDir, 'project.sqlite'));
    requireDesktopSession(session.sessionId).db.exec(
      `PRAGMA user_version = ${DESKTOP_PROJECT_USER_VERSION + 1}`,
    );
    expect(() => reopenDesktopSession(session.sessionId)).toThrow(
      'project.sqlite is not a Jieyu project library',
    );
    const copy = openProject(copyDir);
    try {
      expect(transcription(copy.db, unitId)).toBe('ta');
      expect(() => undoSessionEdit(session.sessionId, copy.db)).toThrow('unit text undo is empty');
      expect(transcription(copy.db, unitId)).toBe('ta');
    } finally {
      copy.close();
    }
  });
});

function seed(sessionId: string): string {
  const media = callDesktopSession(sessionId, 'media.create', {
    relpath: 'a.wav',
    sha256: 'aa',
    duration: 3,
  }) as { id: string };
  const manuscript = callDesktopSession(sessionId, 'manuscripts.create', {
    title: { und: '文稿' },
    mediaId: media.id,
  }) as { id: string };
  const layer = callDesktopSession(sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { zh: '转写' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  return (
    callDesktopSession(sessionId, 'units.create', {
      layerId: layer.id,
      startMs: 0,
      endMs: 1000,
      text: 'ka',
    }) as { id: string }
  ).id;
}

function transcription(db: ReturnType<typeof openProject>['db'], unitId: string): string {
  return (
    db
      .prepare(`SELECT body FROM unit_texts WHERE unit_id = ? AND role = 'transcription'`)
      .get(unitId) as { body: string }
  ).body;
}

function manuscriptGeneration(sessionId: string, unitId: string): number {
  return (
    requireDesktopSession(sessionId)
      .db.prepare(
        `SELECT manuscripts.lifecycle_generation AS generation
         FROM units
         JOIN layers ON layers.id = units.layer_id
         JOIN manuscripts ON manuscripts.id = layers.manuscript_id
         WHERE units.id = ?`,
      )
      .get(unitId) as { generation: number }
  ).generation;
}

function manuscriptId(sessionId: string, unitId: string): string {
  return (
    requireDesktopSession(sessionId)
      .db.prepare(
        `SELECT manuscripts.id AS id
         FROM units
         JOIN layers ON layers.id = units.layer_id
         JOIN manuscripts ON manuscripts.id = layers.manuscript_id
         WHERE units.id = ?`,
      )
      .get(unitId) as { id: string }
  ).id;
}

function layerId(sessionId: string, unitId: string): string {
  return (callDesktopSession(sessionId, 'units.get', { id: unitId }) as { layerId: string })
    .layerId;
}
