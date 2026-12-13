import { fixture, linkSharedAsset } from './historyCoverage.fixture';
import type { readHistorySummary } from './historyJump';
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

it('compares project and three manuscript cursors against a shared-frame model', () => {
  const suffix = fc.array(
    fc.record({
      action: fc.constantFrom('edit', 'undo', 'redo', 'jump', 'drop'),
      scope: fc.integer({ min: 0, max: 3 }),
    }),
    { minLength: 4, maxLength: 18 },
  );
  fc.assert(
    fc.property(suffix, (steps) => {
      const f = fixture();
      try {
        const { assetId, get } = linkSharedAsset(f);
        const units = [f.a, f.b, f.c];
        const scopes = [f.projectScope, ...units.map((u) => u.scope)];
        const base = scopes.map((scope) => f.state(scope).undo.map((frame) => frame.frameId));
        const read = () => [
          get().asset.display_name,
          ...units.map((u) => f.call<Unit>('units.get', { id: u.unit.id }).skipProcessing),
        ];
        const values = read();
        type Step = {
          id: string;
          participants: number[];
          slot: number;
          before: string | boolean;
          after: string | boolean;
        };
        const books = scopes.map(() => ({ undo: [] as Step[], redo: [] as Step[] }));
        const summary = (index: number) =>
          f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', {
            scopeId: scopes[index],
          });
        function check() {
          expect(read()).toEqual(values);
          books.forEach((book, i) => {
            const undo = [...base[i]!, ...book.undo.map((x) => x.id)],
              redo = book.redo.map((x) => x.id);
            const state = f.state(scopes[i]!);
            expect(state.undo.map((x) => x.frameId)).toEqual(undo);
            expect(state.redo.map((x) => x.frameId)).toEqual(redo);
            const view = summary(i);
            expect(view.current).toEqual(undo.at(-1) ?? null);
            expect(view.rows.map((r) => r.frameId)).toEqual([...undo, ...redo.reverse()]);
          });
        }
        const prefix = [
          { action: 'edit', scope: 0 },
          { action: 'edit', scope: 2 },
          { action: 'jump', scope: 0 },
          { action: 'undo', scope: 2 },
          { action: 'jump', scope: 0 },
          { action: 'redo', scope: 1 },
          { action: 'undo', scope: 0 },
          { action: 'edit', scope: 1 },
          { action: 'edit', scope: 3 },
          { action: 'undo', scope: 3 },
          { action: 'drop', scope: 3 },
        ];
        for (const [n, { action, scope }] of [...prefix, ...steps].entries()) {
          const operationId = 'generated-' + n,
            scopeId = scopes[scope]!,
            book = books[scope]!;
          if (action === 'edit') {
            const before = values[scope]!;
            const after = scope === 0 ? operationId : before === false;
            const participants = scope === 0 ? [0, 1, 2] : [scope];
            const method = scope === 0 ? 'assets.patch' : 'units.setSkipProcessing';
            const input =
              scope === 0
                ? {
                    assetId,
                    assetExpectedRevision: get().asset.metadata_revision,
                    assetExpectedGeneration: get().asset.lifecycle_generation,
                    patch: { displayName: after },
                    operationId,
                  }
                : { unitId: units[scope - 1]!.unit.id, skip: after, operationId };
            const saved = f.call(method, input);
            expect(f.call(method, input)).toEqual(saved);
            const frame = f.state(scopeId).undo.at(-1)!;
            expect(frame.operationIds).toEqual([operationId]);
            expect([...frame.scopeIds].sort()).toEqual(participants.map((i) => scopes[i]).sort());
            const obsolete = new Set(participants.flatMap((i) => books[i]!.redo));
            for (const b of books) b.redo = b.redo.filter((step) => !obsolete.has(step));
            const step = { id: frame.frameId, participants, slot: scope, before, after };
            for (const i of participants) books[i]!.undo.push(step);
            values[scope] = after;
          } else {
            const direction = action === 'undo' || action === 'jump' ? 'undo' : 'redo';
            const step = book[direction].at(-1);
            if (step) {
              const blocked = step.participants.some((i) => books[i]![direction].at(-1) !== step);
              const request = f.request(scopeId, direction, operationId);
              if (action === 'jump') {
                const frameId = book.undo.at(-2)?.id ?? base[scope]!.at(-1)!;
                expect(
                  f.call('history.jump', {
                    scopeId,
                    operationId,
                    revisions: request.revisions,
                    epoch: summary(scope).epoch,
                    target: { kind: 'after', frameId },
                  }),
                ).toMatchObject({ status: blocked ? 'blocked' : 'committed' });
              } else if (action === 'drop') {
                if (blocked || book.redo.length > 1) continue;
                f.call('history.drop', {
                  scopeId,
                  direction,
                  frameId: step.id,
                  revisions: request.revisions,
                  epoch: summary(scope).epoch,
                });
              } else if (blocked)
                expect(() => f.call('history.' + direction, request)).toThrow('revision is stale');
              else f.call('history.' + direction, request);
              if (!blocked) {
                for (const i of step.participants) {
                  books[i]![direction].pop();
                  if (action !== 'drop')
                    books[i]![direction === 'undo' ? 'redo' : 'undo'].push(step);
                }
                if (action !== 'drop')
                  values[step.slot] = direction === 'undo' ? step.before : step.after;
              }
            }
          }
          check();
        }
        f.reopen();
        expect(read()).toEqual(values);
      } finally {
        resetDesktopSessions();
        rmSync(f.folder, { recursive: true, force: true });
      }
    }),
    { seed: 20261213, numRuns: 15, verbose: true },
  );
}, 60000);

it.each(['AFTER INSERT ON sources', 'BEFORE INSERT ON edit_receipts'])(
  'rolls back business and candidate history at %s',
  (point) => {
    const f = fixture();
    const input = { operationId: 'fault-source', label: 'Retry', externalId: 'one' };
    const before = f.histories();
    const rows = () => f.db.prepare("SELECT id FROM sources WHERE external_id='one'").all();
    f.db.exec(`CREATE TEMP TRIGGER injected ${point} BEGIN SELECT RAISE(ABORT,'injected'); END`);
    expect(() => f.call('sources.create', input)).toThrow('injected');
    expect(rows()).toEqual([]);
    expect(f.histories()).toEqual(before);
    f.db.exec('DROP TRIGGER injected');
    const saved = f.call('sources.create', input);
    const after = f.histories();
    expect(f.call('sources.create', input)).toEqual(saved);
    expect(rows()).toHaveLength(1);
    expect(f.histories()).toEqual(after);
    expect(f.state(f.projectScope).undo).toHaveLength(before[f.projectScope]!.undo.length + 1);
    f.reopen();
    expect(rows()).toHaveLength(1);
  },
);
