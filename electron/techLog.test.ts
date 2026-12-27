import { afterEach, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startTechLog, recentTechLog } from './techLog';
import { observeOperation, setOperationSink } from '../src/db/desktop/operationTelemetry';
import {
  openDesktopSession,
  closeDesktopSession,
  resetDesktopSessions,
} from '../src/db/desktop/projectSession';
import {
  callDesktopSession,
  callDesktopSessionWithVerifiedFiles,
} from '../src/db/desktop/desktopCall';
afterEach(() => {
  resetDesktopSessions();
  setOperationSink();
});
it('reopens only approved telemetry from a real session, excluding arbitrary data', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ops-'));
  const folder = mkdtempSync(join(tmpdir(), 'project-'));
  startTechLog(dir, '1.0.0');
  const { sessionId } = openDesktopSession(folder, [folder]);
  const secret = 'PRIVATE_BODY_KEY_GLOSS_MEDIA';
  expect(() =>
    callDesktopSession(sessionId, 'units.updateText', { operationId: secret, body: secret }),
  ).toThrow();
  closeDesktopSession(sessionId);
  await expect(
    observeOperation('units.updateText', null, async () => {
      throw new Error(secret);
    }),
  ).rejects.toThrow(secret);
  const file = join(dir, 'operations.jsonl');
  expect(readFileSync(file, 'utf8')).not.toContain(secret);
  const events = recentTechLog(dir);
  expect(events.map((e) => e.method)).toEqual([
    'units.updateText',
    'project.close',
    'units.updateText',
    'project.open',
    'startup',
  ]);
  expect(events[2]).toMatchObject({
    outcome: 'failed',
    operationHash: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  appendFileSync(
    file,
    JSON.stringify({ ...events[0], extra: secret }) +
      '\n' +
      JSON.stringify({ ...events[0], method: secret }) +
      '\n',
  );
  expect(JSON.stringify(recentTechLog(dir))).not.toContain(secret);
});
it('rotates to two archives', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ops-'));
  startTechLog(dir, '1.0.0', 250);
  for (let i = 0; i < 15; i++) observeOperation('units.updateText', {}, () => true);
  expect(readdirSync(dir).sort()).toEqual([
    'operations.jsonl',
    'operations.jsonl.1',
    'operations.jsonl.2',
  ]);
});

it('includes rejected host preflight and failed session opens exactly once', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ops-'));
  startTechLog(dir, '1.0.0');
  expect(() => openDesktopSession(dir, [])).toThrow();
  await expect(
    callDesktopSessionWithVerifiedFiles('missing', 'participants.save', {}),
  ).rejects.toThrow();
  expect(recentTechLog(dir).map((e) => [e.method, e.outcome])).toEqual([
    ['participants.save', 'failed'],
    ['project.open', 'failed'],
    ['startup', 'ok'],
  ]);
});
it('records blocked history results and excludes read queries', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ops-'));
  startTechLog(dir, '1.0.0');
  observeOperation('assets.inspect', {}, () => true);
  observeOperation('history.jump', {}, () => ({ status: 'blocked' }));
  expect(recentTechLog(dir).map((e) => e.outcome)).toEqual(['blocked', 'ok']);
});
it('reports failed initialization after opening a valid database', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ops-'));
  const folder = mkdtempSync(join(tmpdir(), 'project-'));
  startTechLog(dir, '1.0.0');
  closeDesktopSession(openDesktopSession(folder, [folder]).sessionId);
  expect(() => openDesktopSession(folder, [folder], undefined, {})).toThrow('already initialized');
  expect(recentTechLog(dir)[0]).toMatchObject({ method: 'project.open', outcome: 'failed' });
});
