import { callDesktopSession } from '../../db/desktop/desktopCall';
import { it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import { fixture, tempFolder } from '../../db/desktop/historyCoverage.fixture';
import {
  closeDesktopSession,
  openDesktopSession,
  requireDesktopSession,
} from '../../db/desktop/projectSession';
import { receiptOf } from '../../db/desktop/editReceipts';
import { getUnit } from '../../db/desktop/units';
import { runCli } from './runCli';
const cmd = 'units.clearSourceRangeReview';
function setup() {
  const f = fixture(),
    unitId = f.a.unit.id,
    projectId = f.call<{ id: string }>('project.get').id;
  const userData = tempFolder('range-'),
    file = join(userData, 'input.json');
  f.db
    .prepare('UPDATE units SET source_range_review_required=1 WHERE id IN (?,?)')
    .run(unitId, f.b.unit.id);
  const run = (code: number, ...argv: string[]) => {
    const r = runCli([...argv, '--json'], {
      userData,
      logs: userData,
      version: '1',
      systemLocale: 'en-US',
    });
    expect(r.exitCode, r.stdout).toBe(code);
    return JSON.parse(r.stdout);
  };
  const input = { projectId, unitId, operationId: 'review' };
  const call = (code: number, params: object, ...flags: string[]) => {
    writeFileSync(file, JSON.stringify({ ...input, ...params }));
    return run(code, cmd, f.folder, '--input', file, ...flags);
  };
  return {
    f,
    unitId,
    input,
    run,
    call,
    bytes: () => readFileSync(join(f.folder, 'project.sqlite')),
  };
}
it('clears only the selected review flag and verifies it across desktop reopens', () => {
  const { f, unitId, input, run, call, bytes } = setup();
  const spec = run(0, 'schema', 'cli.clearRangeReview').capability;
  const ajv = new Ajv();
  expect(ajv.compile(spec.inputSchema)(input)).toBe(true);
  const valid = ajv.compile(spec.outputSchema);
  call(3, {});
  const original = getUnit(f.db, unitId);
  closeDesktopSession(f.sessionId);
  const initial = bytes();
  call(2, { unitId: 'missing' });
  call(2, { projectId: 'other' });
  call(2, { cleared: true });
  const preview = call(0, {});
  expect(valid(preview)).toBe(true);
  expect(preview).toMatchObject({ unitId, reviewRequired: true, after: false });
  call(2, {}, '--confirm', preview.confirmation + 'x');
  expect(bytes().equals(initial)).toBe(true);
  const done = call(0, {}, '--confirm', preview.confirmation);
  expect(valid(done)).toBe(true);
  expect(done).toMatchObject({ unitId, status: 'committed', undo: 'none' });
  expect(call(0, {}, '--verify')).toEqual(done);
  expect(call(0, {}, '--confirm', preview.confirmation)).toEqual(done);
  expect(call(6, { unitId: f.b.unit.id }, '--verify').status).toBe('conflict');
  expect(call(0, { operationId: 'next' }).reviewRequired).toBe(false);
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  try {
    const { db } = requireDesktopSession(sessionId);
    expect(getUnit(db, unitId)).toMatchObject({
      ...original,
      updatedAt: expect.any(String),
      sourceRangeReviewRequired: false,
    });
    expect(getUnit(db, f.b.unit.id)?.sourceRangeReviewRequired).toBe(true);
    expect(receiptOf(db, 'review')?.kind).toBe('sourceRangeReviewClear');
  } finally {
    closeDesktopSession(sessionId);
  }
});
it('rolls back the flag when the receipt cannot be persisted', () => {
  const { f, call, unitId } = setup();
  closeDesktopSession(f.sessionId);
  const { confirmation } = call(0, {});
  const stringify = JSON.stringify;
  let interrupted = false;
  const fault = vi.spyOn(JSON, 'stringify').mockImplementation((value) => {
    if (value?.unitId === unitId && value.cleared === true) {
      interrupted = true;
      throw Error('receipt fault');
    }
    return stringify(value);
  });
  try {
    call(1, {}, '--confirm', confirmation);
  } finally {
    fault.mockRestore();
  }
  expect(interrupted).toBe(true);
  expect(call(0, {}, '--verify').status).toBe('not-submitted');
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  try {
    expect(getUnit(requireDesktopSession(sessionId).db, unitId)?.sourceRangeReviewRequired).toBe(
      true,
    );
  } finally {
    closeDesktopSession(sessionId);
  }
});
it('rejects a time draft and an approval issued before the desktop changed the same unit', () => {
  const { f, call, unitId, bytes } = setup();
  f.call('units.putTimeDraft', {
    unitId: f.b.unit.id,
    edge: 'start',
    baseMs: 0,
    rawInput: '0.',
    issue: null,
  });
  closeDesktopSession(f.sessionId);
  const initial = bytes();
  call(2, { unitId: f.b.unit.id });
  expect(bytes().equals(initial)).toBe(true);
  const { confirmation } = call(0, {});
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  try {
    callDesktopSession(sessionId, cmd, { unitId, operationId: 'desktop-clear' });
  } finally {
    closeDesktopSession(sessionId);
  }
  const after = bytes();
  expect(call(0, { operationId: 'desktop-clear' }, '--verify').unitId).toBe(unitId);
  call(2, {}, '--confirm', confirmation);
  expect(call(0, {}, '--verify').status).toBe('not-submitted');
  expect(bytes().equals(after)).toBe(true);
});
