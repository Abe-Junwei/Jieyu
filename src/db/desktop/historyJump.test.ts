import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect } from 'vitest';
import { callDesktopFixture } from '../../test/desktopLayerFixture';
import { openDesktopSession, resetDesktopSessions } from './projectSession';
import { readCommittedHistory, manuscriptScope } from './sessionHistory';
import { historyPath, type HistoryTarget, type readHistorySummary } from './historyJump';

it('projects only committed steps, resolves both directions and rejects abandoned targets', () => {
  const folder = mkdtempSync(join(tmpdir(), 'history-summary-'));
  try {
    let { sessionId } = openDesktopSession(folder, [folder]);
    const call = <T = unknown>(method: string, args: unknown) =>
      callDesktopFixture(sessionId, method, args) as T;
    const { id: manuscriptId } = call<{ id: string }>('manuscripts.create', {
      title: { und: 'History' },
      mediaId: null,
    });
    const scopeId = manuscriptScope(manuscriptId);
    const read = () =>
      call<ReturnType<typeof readHistorySummary>>('history.readSummary', { scopeId });
    const books = () => readCommittedHistory().books.get(sessionId);
    const path = (target: HistoryTarget, summary = read()) =>
      historyPath(books(), read().epoch, { ...summary, target });
    const initial = { kind: 'initial' } as const;
    expect(read().rows).toMatchObject([{ kind: 'manuscriptCreate' }]);
    resetDesktopSessions();
    sessionId = openDesktopSession(folder, [folder]).sessionId;
    expect(read()).toMatchObject({
      sessionId,
      current: null,
      rows: [],
      revisions: { [scopeId]: 0 },
    });
    expect(path(initial).frames).toEqual([]);
    expect(books()?.has(scopeId)).toBeFalsy();
    expect(() => call('history.readSummary', { scopeId: 'project/other' })).toThrow(
      'scope is missing',
    );
    const { id: layerId } = call<{ id: string }>('layers.create', {
      manuscriptId,
      key: 'tx',
      name: { und: 'Text' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const { id: unitId } = call<{ id: string }>('units.create', {
      layerId,
      startMs: null,
      endMs: null,
      text: 'private body',
    });
    const edit = (text: string, operationId: string) =>
      call('units.updateText', { unitId, text, operationId });
    edit('private revision', 'secret-operation');
    const full = read();
    expect(full.rows.at(-1)).toMatchObject({ kind: 'text', segment: 1 });
    expect(JSON.stringify(full)).not.toMatch(
      /private|secret-operation|operationIds|groupId|\.sqlite/,
    );
    const after = (frameId: string) => ({ kind: 'after', frameId }) as const;
    const ids = full.rows.map((row) => row.frameId);
    expect(ids).toHaveLength(3);
    expect(path(after(ids[2]!)).frames).toHaveLength(0);
    expect(path(after(ids[0]!)).frames.map((frame) => frame.frameId)).toEqual([ids[2], ids[1]]);
    expect(path(initial).frames.map((frame) => frame.frameId)).toEqual([...ids].reverse());
    const undo = (operationId: string) => {
      const { current, revisions } = read();
      call('history.undo', { scopeId, frameId: current, revisions, operationId });
    };
    undo('first');
    undo('second');
    expect(read().rows).toEqual(full.rows);
    expect(path(after(ids[2]!)).direction).toBe('redo');
    expect(path(after(ids[2]!)).frames.map((frame) => frame.frameId)).toEqual(ids.slice(1));
    expect(() => path(initial, full)).toThrow('revision is stale');
    expect(() => path(initial, { ...full, epoch: full.epoch - 1 })).toThrow('session is stale');
    call('history.redo', {
      scopeId,
      frameId: ids[1],
      revisions: read().revisions,
      operationId: 'redo',
    });
    const prompt = {
      scopeId,
      direction: 'undo',
      epoch: read().epoch,
      frameId: read().current,
      revisions: read().revisions,
    };
    edit('branch', 'new');
    const branched = read();
    expect(() => call('history.drop', prompt)).toThrow('step is stale');
    expect(() => call('history.drop', { ...prompt, revisions: branched.revisions })).toThrow(
      'step is stale',
    );
    expect(read()).toEqual(branched);
    expect(
      call('history.drop', { ...prompt, revisions: branched.revisions, frameId: branched.current }),
    ).toBe(true);
    expect(read().current).toBe(prompt.frameId);
    expect(() => path(after(ids[2]!))).toThrow('step is stale');
  } finally {
    resetDesktopSessions();
    rmSync(folder, { recursive: true, force: true });
  }
});
