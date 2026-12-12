import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { expect, it } from 'vitest';
import { callDesktopFixture } from '../../test/desktopLayerFixture';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import { manuscriptScope, type historyState } from './sessionHistory';
import type { Unit } from './units';

type Row = Pick<Unit, 'id' | 'text' | 'startMs' | 'endMs'>;
const action = fc.record({
  kind: fc.constantFrom('split', 'merge', 'undo', 'redo', 'jump'),
  index: fc.nat({ max: 100 }),
  cut: fc.nat({ max: 100 }),
});

it('preserves text, time spans and identities through generated split/merge/undo/redo sequences and reopen', () => {
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom('a', '中', '🙂', 'e\u0301', ' '), { minLength: 2, maxLength: 20 }),
      fc.array(action, { minLength: 1, maxLength: 25 }),
      (characters, actions) => {
        const folder = mkdtempSync(join(tmpdir(), 'jieyu-history-property-'));
        try {
          writeFileSync(join(folder, 'audio.wav'), '');
          const { sessionId } = openDesktopSession(folder, [folder]);
          const call = <T = unknown>(method: string, input: unknown = {}) =>
            callDesktopFixture(sessionId, method, input) as T;
          const media = call<{ id: string }>('media.create', {
            relpath: 'audio.wav',
            sha256: 'aa',
            duration: 2,
          });
          const manuscript = call<{ id: string }>('manuscripts.create', {
            title: { und: 'Synthetic history property' },
            mediaId: media.id,
          });
          const layer = call<{ id: string }>('layers.create', {
            manuscriptId: manuscript.id,
            key: 'tx',
            name: { und: 'Text' },
            tierType: 'time-aligned',
            contentType: 'transcription',
          });
          const text = characters.join('');
          const original = call<Unit>('units.create', {
            layerId: layer.id,
            startMs: 0,
            endMs: 1000,
            text,
          });
          let expected: Row[] = [{ id: original.id, text, startMs: 0, endMs: 1000 }];
          const undo: Row[][] = [];
          const redo: Row[][] = [];
          const scopeId = manuscriptScope(manuscript.id);
          const history = () => call<ReturnType<typeof historyState>>('history.state', { scopeId });
          const initialUndoCount = history().undo.length;
          const verify = (checkHistory = true) => {
            const rows = call<Unit[]>('units.list', { layerId: layer.id });
            expect(
              rows.map(({ id, text, startMs, endMs }) => ({ id, text, startMs, endMs })),
            ).toEqual(expected);
            expect(rows.map((row) => row.text).join('')).toBe(text);
            expect(rows.map((row) => row.sortOrder)).toEqual(rows.map((_, i) => i));
            expect(rows.every((row) => row.parentUnitId === null && row.layerId === layer.id)).toBe(
              true,
            );
            expect(
              requireDesktopSession(sessionId).db.prepare('PRAGMA foreign_key_check').all(),
            ).toEqual([]);
            if (checkHistory) {
              expect(history().undo).toHaveLength(initialUndoCount + undo.length);
              expect(history().redo).toHaveLength(redo.length);
            }
          };
          // Exercise all four operations even when the generated suffix shrinks to one action.
          const prefix = ['split', 'merge', 'undo', 'undo', 'redo', 'redo', 'undo'] as const;
          for (const step of [...prefix.map((kind) => ({ kind, index: 0, cut: 0 })), ...actions]) {
            if (step.kind === 'jump') {
              const { rows, epoch, revisions } = call<{
                rows: { frameId: string }[];
                epoch: number;
                revisions: Record<string, number>;
              }>('history.readSummary', { scopeId });
              const destination = step.index % (undo.length + redo.length + 1);
              const frameId = rows[initialUndoCount + destination - 1]!.frameId;
              const result = call<{ moved: number }>('history.jump', {
                scopeId,
                epoch,
                revisions,
                target: { kind: 'after', frameId },
                operationId: randomUUID(),
              });
              expect(result.moved).toBe(Math.abs(destination - undo.length));
              while (undo.length > destination) {
                redo.push(expected);
                expected = undo.pop()!;
              }
              while (undo.length < destination) {
                undo.push(expected);
                expected = redo.pop()!;
              }
            } else if (step.kind === 'undo' || step.kind === 'redo') {
              const source = step.kind === 'undo' ? undo : redo;
              const target = step.kind === 'undo' ? redo : undo;
              if (source.length === 0) continue;
              const state = history();
              call(`history.${step.kind}`, {
                scopeId,
                frameId: state[step.kind].at(-1)!.frameId,
                revisions: { [scopeId]: state.revision },
                operationId: randomUUID(),
              });
              target.push(expected);
              expected = source.pop()!;
            } else if (step.kind === 'split') {
              const candidates = expected.filter(
                (row) => row.endMs! - row.startMs! >= 20 && Array.from(row.text).length >= 2,
              );
              if (candidates.length === 0) continue;
              const row = candidates[step.index % candidates.length]!;
              const codepoints = Array.from(row.text);
              const cutIndex = codepoints
                .slice(0, 1 + (step.cut % (codepoints.length - 1)))
                .join('').length;
              const time = row.startMs! + Math.floor((row.endMs! - row.startMs!) / 2);
              const split = call<{ left: Unit; right: Unit }>('units.split', {
                unitId: row.id,
                time,
                cutIndex,
                operationId: randomUUID(),
              });
              const next = [...expected];
              next.splice(
                expected.indexOf(row),
                1,
                {
                  id: split.left.id,
                  text: row.text.slice(0, cutIndex),
                  startMs: row.startMs,
                  endMs: time,
                },
                {
                  id: split.right.id,
                  text: row.text.slice(cutIndex),
                  startMs: time,
                  endMs: row.endMs,
                },
              );
              undo.push(expected);
              redo.length = 0;
              expected = next;
            } else {
              if (expected.length < 2) continue;
              const index = step.index % (expected.length - 1);
              const left = expected[index]!;
              const right = expected[index + 1]!;
              const merged = call<Unit>('units.merge', {
                keepId: left.id,
                removeId: right.id,
                separator: '',
                operationId: randomUUID(),
              });
              const next = [...expected];
              next.splice(index, 2, {
                id: merged.id,
                text: left.text + right.text,
                startMs: left.startMs,
                endMs: right.endMs,
              });
              undo.push(expected);
              redo.length = 0;
              expected = next;
            }
            verify();
          }
          call('reopen');
          verify(false);
        } finally {
          resetDesktopSessions();
          rmSync(folder, { recursive: true, force: true });
        }
      },
    ),
    { seed: 20261206, numRuns: 40 },
  );
}, 30_000);
