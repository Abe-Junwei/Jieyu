import { readSpeakerAssignmentBasis } from './speakerAssign';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createDesktopClient } from './client';
import { callDesktopFixture as callDesktopSession } from '../../test/desktopLayerFixture';
import {
  closeDesktopSession,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';

const roots: string[] = [];

function folder(): string {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-edit-receipts-'));
  roots.push(root);
  writeFileSync(join(root, 'a.wav'), '');
  return root;
}

afterEach(() => {
  resetDesktopSessions();
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots.length = 0;
});

function fresh() {
  const dir = folder();
  return openDesktopSession(dir, [dir]);
}

function layer(sessionId: string): string {
  const media = callDesktopSession(sessionId, 'media.create', {
    relpath: 'a.wav',
    sha256: 'aa',
    duration: 3,
  }) as { id: string };
  const manuscript = callDesktopSession(sessionId, 'manuscripts.create', {
    title: { und: '文稿' },
    mediaId: media.id,
  }) as { id: string };
  return (
    callDesktopSession(sessionId, 'layers.create', {
      manuscriptId: manuscript.id,
      key: 'tx',
      name: { zh: '转写' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    }) as { id: string }
  ).id;
}

function create(sessionId: string, layerId: string, text: string, operationId?: string): string {
  return (
    callDesktopSession(sessionId, 'units.create', {
      layerId,
      startMs: 0,
      endMs: 1000,
      text,
      ...(operationId === undefined ? {} : { operationId }),
    }) as { id: string }
  ).id;
}

function rows(sessionId: string, table: string): number {
  return (
    requireDesktopSession(sessionId).db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as {
      n: number;
    }
  ).n;
}

describe('desktop edit receipts', () => {
  it.each(['unit', 'project'] as const)(
    'recovers a committed generic %s note reply and replays it after reopen',
    async (kind) => {
      const session = fresh();
      const unitId = create(session.sessionId, layer(session.sessionId), 'text');
      const anchor = kind === 'unit' ? { kind, unitId } : { kind };
      let lost = false;
      const client = createDesktopClient({
        desktopCall: async (sessionId, method, args) => {
          const result = callDesktopSession(sessionId, method, args);
          if (method === 'notes.create' && !lost) {
            lost = true;
            throw new Error('lost reply after commit');
          }
          return result;
        },
      });
      const note = await client.createNote(session.sessionId, {
        anchor,
        content: { default: 'memo' },
      });
      const receipt = requireDesktopSession(session.sessionId)
        .db.prepare("SELECT operation_id FROM edit_receipts WHERE kind = 'noteCreate'")
        .get() as { operation_id: string };
      const folder = roots[roots.length - 1]!;
      closeDesktopSession(session.sessionId);
      const reopened = openDesktopSession(folder, [folder]);
      const payload = { anchor, content: { default: 'memo' }, operationId: receipt.operation_id };
      expect(callDesktopSession(reopened.sessionId, 'notes.create', payload)).toEqual(note);
      expect(
        callDesktopSession(reopened.sessionId, 'notes.list', { anchorKind: kind }),
      ).toMatchObject([{ id: note.id, content: { default: 'memo' } }]);
      expect(rows(reopened.sessionId, 'notes')).toBe(1);
      expect(() =>
        callDesktopSession(reopened.sessionId, 'notes.create', {
          ...payload,
          content: { default: 'changed' },
        }),
      ).toThrow('operation id conflict');
      expect(rows(reopened.sessionId, 'notes')).toBe(1);
    },
  );

  it('retries a generic note that never reached the writer and stores one result', async () => {
    const session = fresh();
    let lost = false;
    const client = createDesktopClient({
      desktopCall: async (sessionId, method, args) => {
        if (method === 'notes.create' && !lost) {
          lost = true;
          throw new Error('request was not delivered');
        }
        return callDesktopSession(sessionId, method, args);
      },
    });
    const note = await client.createNote(session.sessionId, {
      anchor: { kind: 'project' },
      content: { default: 'one request' },
    });
    expect(
      callDesktopSession(session.sessionId, 'notes.list', { anchorKind: 'project' }),
    ).toMatchObject([{ id: note.id }]);
    expect(rows(session.sessionId, 'notes')).toBe(1);
  });

  it('retries a lost note response with the same id and leaves exactly one undo step', async () => {
    const session = fresh();
    const id = create(session.sessionId, layer(session.sessionId), '句');
    let lost = false;
    const client = createDesktopClient({
      desktopCall: async (sessionId, method, args) => {
        const result = callDesktopSession(sessionId, method as never, args as never);
        if (method === 'notes.editUnits' && !lost) {
          lost = true;
          throw new Error('lost reply');
        }
        return result;
      },
    });
    const payload = {
      unitIds: [id],
      action: 'add' as const,
      content: { zh: '备注' },
      operationId: 'stable-note',
    };
    const made = await client.editUnitNotes(session.sessionId, payload);
    expect(await client.editUnitNotes(session.sessionId, payload)).toEqual(made);
    expect(rows(session.sessionId, 'notes')).toBe(1);
    callDesktopSession(session.sessionId, 'units.undo', {});
    expect(rows(session.sessionId, 'notes')).toBe(0);
    expect(rows(session.sessionId, 'units')).toBe(1);
  });

  it('recovers a lost create-and-assign response without a second speaker or undo frame', async () => {
    const session = fresh();
    const id = create(session.sessionId, layer(session.sessionId), '句');
    let lost = false;
    const client = createDesktopClient({
      desktopCall: async (sessionId, method, args) => {
        const value = callDesktopSession(sessionId, method as never, args as never);
        if (method === 'speakers.createAndAssign' && !lost) {
          lost = true;
          throw new Error('lost reply');
        }
        return value;
      },
    });
    const payload = {
      name: '阿达',
      unitIds: [id],
      operationId: 'stable-person',
      assignmentBasis: readSpeakerAssignmentBasis(requireDesktopSession(session.sessionId).db, {
        unitIds: [id],
      }),
    };
    const made = await client.createAndAssignSpeaker(session.sessionId, payload);
    expect(await client.createAndAssignSpeaker(session.sessionId, payload)).toEqual(made);
    expect(rows(session.sessionId, 'speakers')).toBe(1);
    callDesktopSession(session.sessionId, 'units.undo', {});
    expect(callDesktopSession(session.sessionId, 'units.get', { id })).toMatchObject({
      speakerId: null,
    });
    // The next step is creation, not a duplicate assignment frame.
    callDesktopSession(session.sessionId, 'units.undo', {});
    expect(callDesktopSession(session.sessionId, 'units.get', { id })).toBeNull();
  });

  it('replays a committed edit without running it again and refuses a reused id', () => {
    const session = fresh();
    const layerId = layer(session.sessionId);
    const id = create(session.sessionId, layerId, '句');
    const move = { unitId: id, edge: 'end', time: 1500, operationId: 'op-move' };
    const first = callDesktopSession(session.sessionId, 'units.moveEdge', move);
    expect(callDesktopSession(session.sessionId, 'units.moveEdge', move)).toEqual(first);
    expect(rows(session.sessionId, 'edit_receipts')).toBe(1);

    expect(() =>
      callDesktopSession(session.sessionId, 'units.moveEdge', { ...move, time: 1700 }),
    ).toThrow('operation id conflict');
    expect(callDesktopSession(session.sessionId, 'units.get', { id })).toMatchObject({
      endMs: 1500,
    });
    // One move frame above the create frame: the replay added none.
    expect(callDesktopSession(session.sessionId, 'units.undo', {})).toMatchObject({ endMs: 1000 });
    callDesktopSession(session.sessionId, 'units.undo', {});
    expect(callDesktopSession(session.sessionId, 'units.get', { id })).toBeNull();
    expect(callDesktopSession(session.sessionId, 'units.undo', {})).toEqual([]);
    // The initial manuscript is now an independent step below the layer.
    expect(callDesktopSession(session.sessionId, 'manuscripts.list', {})).toHaveLength(1);
    expect(callDesktopSession(session.sessionId, 'units.undo', {})).toEqual([]);
    expect(callDesktopSession(session.sessionId, 'manuscripts.list', {})).toEqual([]);
    expect(() => callDesktopSession(session.sessionId, 'units.undo', {})).toThrow(/is empty$/);
  });

  it('keeps receipts when the unit is deleted and across reopen', () => {
    const dir = folder();
    const session = openDesktopSession(dir, [dir]);
    const id = create(session.sessionId, layer(session.sessionId), '句', 'op-create');
    callDesktopSession(session.sessionId, 'units.delete', { unitId: id, operationId: 'op-delete' });
    callDesktopSession(session.sessionId, 'units.undo', { operationId: 'op-undo' });
    callDesktopSession(session.sessionId, 'units.delete', {
      unitId: id,
      operationId: 'op-delete-2',
    });
    closeDesktopSession(session.sessionId);

    const again = openDesktopSession(dir, [dir]);
    expect(rows(again.sessionId, 'edit_receipts')).toBe(4);
    expect(
      callDesktopSession(again.sessionId, 'units.inspectEdit', {
        operationId: 'op-delete',
        kind: 'delete',
        payload: { unitId: id },
      }),
    ).toEqual({ status: 'committed', result: { id } });
    expect(
      callDesktopSession(again.sessionId, 'units.inspectEdit', {
        operationId: 'op-delete',
        kind: 'delete',
        payload: { unitId: 'other' },
      }),
    ).toEqual({ status: 'conflict' });
    expect(
      callDesktopSession(again.sessionId, 'units.inspectEdit', {
        operationId: 'op-never',
        kind: 'delete',
        payload: { unitId: id },
      }),
    ).toEqual({ status: 'not-submitted' });
    expect(
      callDesktopSession(again.sessionId, 'units.delete', { unitId: id, operationId: 'op-delete' }),
    ).toEqual({ id });
    expect(callDesktopSession(again.sessionId, 'units.get', { id })).toBeNull();
  });

  it('writes no receipt when the edit is refused', () => {
    const session = fresh();
    const id = create(session.sessionId, layer(session.sessionId), '句');
    expect(() =>
      callDesktopSession(session.sessionId, 'units.moveEdge', {
        unitId: id,
        edge: 'end',
        time: 9000,
        operationId: 'op-out',
      }),
    ).toThrow();
    expect(rows(session.sessionId, 'edit_receipts')).toBe(0);
  });

  it('keeps a stale redo on the stack until it is dropped explicitly', () => {
    const session = fresh();
    const id = create(session.sessionId, layer(session.sessionId), '句');
    callDesktopSession(session.sessionId, 'units.moveEdge', {
      unitId: id,
      edge: 'end',
      time: 1500,
    });
    callDesktopSession(session.sessionId, 'units.undo', {});
    requireDesktopSession(session.sessionId)
      .db.prepare('UPDATE units SET end_ms = 1200 WHERE id = ?')
      .run(id);
    for (let i = 0; i < 2; i += 1) {
      expect(() => callDesktopSession(session.sessionId, 'units.redo', {})).toThrow(/is stale$/);
    }
    expect(callDesktopSession(session.sessionId, 'units.get', { id })).toMatchObject({
      endMs: 1200,
    });
    const stale = callDesktopSession(session.sessionId, 'units.redo', {
      reportStale: true,
      operationId: 'failed-redo',
    }) as { stale: Record<string, unknown> };
    expect(stale).toMatchObject({
      stale: { direction: 'redo', frameId: expect.any(String), epoch: expect.any(Number) },
    });
    expect(callDesktopSession(session.sessionId, 'history.drop', stale.stale)).toBe(true);
    expect(() => callDesktopSession(session.sessionId, 'units.redo', {})).toThrow(/is empty$/);
  });

  it('never drops an intervening edit from a stale undo prompt', () => {
    const { sessionId } = fresh();
    const id = create(sessionId, layer(sessionId), 'text');
    callDesktopSession(sessionId, 'units.moveEdge', { unitId: id, edge: 'end', time: 1500 });
    requireDesktopSession(sessionId).db.prepare('UPDATE units SET end_ms=1200 WHERE id=?').run(id);
    const { stale } = callDesktopSession(sessionId, 'units.undo', {
      reportStale: true,
      operationId: 'stale',
    }) as { stale: { scopeId: string } };
    callDesktopSession(sessionId, 'units.setSkipProcessing', {
      unitId: id,
      skip: true,
      operationId: 'new',
    });
    const read = () => callDesktopSession(sessionId, 'history.state', { scopeId: stale.scopeId });
    const before = read();
    expect(() => callDesktopSession(sessionId, 'history.drop', stale)).toThrow(
      'history step is stale',
    );
    expect(read()).toEqual(before);
    callDesktopSession(sessionId, 'units.undo', { operationId: 'undo-new' });
    expect(callDesktopSession(sessionId, 'units.get', { id })).toMatchObject({
      skipProcessing: false,
      endMs: 1200,
    });
    expect(() => callDesktopSession(sessionId, 'history.drop', stale)).toThrow(
      'history revision is stale',
    );
  });

  it('counts exactly what a delete removes', () => {
    const session = fresh();
    const id = create(session.sessionId, layer(session.sessionId), 'ka-ra na');
    callDesktopSession(session.sessionId, 'analysis.segmentWords', { unitId: id });
    callDesktopSession(session.sessionId, 'analysis.segmentMorphemes', { unitId: id });
    const note = callDesktopSession(session.sessionId, 'notes.create', {
      anchor: { kind: 'unit', unitId: id },
      content: { zh: '注' },
    }) as { id: string };
    const field = callDesktopSession(session.sessionId, 'customFields.createDefinition', {
      targetType: 'note',
      name: { zh: '注' },
      fieldType: 'text',
      required: false,
    }) as { id: string };
    callDesktopSession(session.sessionId, 'customFields.setValue', {
      definitionId: field.id,
      targetType: 'note',
      targetId: note.id,
      value: 'v',
      expectedRevision: 1,
    });
    callDesktopSession(session.sessionId, 'units.putTextDraft', {
      unitId: id,
      rawInput: 'ka-ra',
      baseBody: 'ka-ra na',
    });
    callDesktopSession(session.sessionId, 'units.putTimeDraft', {
      unitId: id,
      edge: 'end',
      rawInput: '1.',
      baseMs: 1000,
      issue: null,
    });
    const tables = {
      tokens: 'tokens',
      morphemes: 'morphemes',
      notes: 'notes',
      customFieldValues: 'custom_field_values',
    } as const;
    const before = Object.fromEntries(
      Object.entries(tables).map(([key, table]) => [key, rows(session.sessionId, table)]),
    );
    const drafts =
      rows(session.sessionId, 'unit_text_drafts') + rows(session.sessionId, 'unit_time_drafts');
    const preview = callDesktopSession(session.sessionId, 'units.deletePreview', {
      unitId: id,
    }) as Record<string, number>;
    expect(preview).toMatchObject({
      tokens: 2,
      morphemes: 2,
      notes: 1,
      customFieldValues: 1,
      drafts: 2,
    });

    callDesktopSession(session.sessionId, 'units.delete', { unitId: id });
    for (const [key, table] of Object.entries(tables)) {
      expect(before[key]! - rows(session.sessionId, table), key).toBe(preview[key]);
    }
    expect(
      drafts -
        rows(session.sessionId, 'unit_text_drafts') -
        rows(session.sessionId, 'unit_time_drafts'),
    ).toBe(preview.drafts);
  });

  it('marks a time draft typed against an older edge as a conflict, also after reopen', () => {
    const dir = folder();
    const session = openDesktopSession(dir, [dir]);
    const id = create(session.sessionId, layer(session.sessionId), '句');
    callDesktopSession(session.sessionId, 'units.moveEdge', {
      unitId: id,
      edge: 'end',
      time: 1500,
    });
    callDesktopSession(session.sessionId, 'units.putTimeDraft', {
      unitId: id,
      edge: 'end',
      rawInput: '00:00:01.2',
      baseMs: 1500,
      issue: null,
    });
    expect(callDesktopSession(session.sessionId, 'units.readTimeDraft', { unitId: id })).toEqual([
      expect.objectContaining({ currentMs: 1500, conflict: false }),
    ]);
    callDesktopSession(session.sessionId, 'units.undo', {});
    closeDesktopSession(session.sessionId);

    const again = openDesktopSession(dir, [dir]);
    expect(callDesktopSession(again.sessionId, 'units.readTimeDraft', { unitId: id })).toEqual([
      expect.objectContaining({
        rawInput: '00:00:01.2',
        baseMs: 1500,
        currentMs: 1000,
        conflict: true,
      }),
    ]);
  });
});

describe('desktop client receipted edits', () => {
  const input = { layerId: 'layer', startMs: 0, endMs: 1, text: '句' };

  it('adopts the stored result when the lost call had committed', async () => {
    const methods: string[] = [];
    const client = createDesktopClient({
      desktopCall: (_session, method) => {
        methods.push(method);
        if (method === 'units.create') return Promise.reject(new Error('response lost'));
        return Promise.resolve({ status: 'committed', result: { id: 'u1' } });
      },
    });
    await expect(client.createUnit('s', input)).resolves.toEqual({ id: 'u1' });
    expect(methods).toEqual(['units.create', 'units.inspectEdit']);
  });

  it('retries once with the same id when the call never reached the library', async () => {
    const ids: unknown[] = [];
    const client = createDesktopClient({
      desktopCall: (_session, method, args) => {
        if (method === 'units.inspectEdit') return Promise.resolve({ status: 'not-submitted' });
        ids.push((args as { operationId: string }).operationId);
        return ids.length === 1
          ? Promise.reject(new Error('response lost'))
          : Promise.resolve({ id: 'u2' });
      },
    });
    await expect(client.createUnit('s', input)).resolves.toEqual({ id: 'u2' });
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  it('reads the stored result when the retry reply is also lost', async () => {
    let creates = 0;
    let inspections = 0;
    const client = createDesktopClient({
      desktopCall: (_session, method) => {
        if (method === 'units.create') {
          creates += 1;
          return Promise.reject(new Error('response lost'));
        }
        inspections += 1;
        return Promise.resolve(
          inspections === 1
            ? { status: 'not-submitted' }
            : { status: 'committed', result: { id: 'u3' } },
        );
      },
    });
    await expect(client.createUnit('s', input)).resolves.toEqual({ id: 'u3' });
    expect(creates).toBe(2);
    expect(inspections).toBe(2);
  });

  it('reports an unknown outcome when a lost retry still cannot be checked', async () => {
    let inspections = 0;
    const client = createDesktopClient({
      desktopCall: (_session, method) => {
        if (method === 'units.inspectEdit') {
          inspections += 1;
          return inspections === 1
            ? Promise.resolve({ status: 'not-submitted' })
            : Promise.resolve({ status: 'conflict' });
        }
        return Promise.reject(new Error('response lost'));
      },
    });
    await expect(client.createUnit('s', input)).rejects.toThrow('edit outcome is unknown');
    expect(inspections).toBe(2);
  });

  it('reports an unknown outcome when the library cannot be asked', async () => {
    let calls = 0;
    const client = createDesktopClient({
      desktopCall: () => {
        calls += 1;
        return Promise.reject(new Error('response lost'));
      },
    });
    await expect(client.createUnit('s', input)).rejects.toThrow('edit outcome is unknown');
    expect(calls).toBe(2);
  });
});
