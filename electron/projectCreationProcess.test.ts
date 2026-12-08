import { EventEmitter } from 'node:events';
import { beforeEach, expect, it, vi } from 'vitest';
import { runProjectCreation } from './projectCreationProcess';

const { fork } = vi.hoisted(() => ({ fork: vi.fn() }));
vi.mock('electron', () => ({ utilityProcess: { fork } }));
let child: EventEmitter & { postMessage: ReturnType<typeof vi.fn>; kill: ReturnType<typeof vi.fn> };
beforeEach(() => {
  fork.mockReset();
  child = Object.assign(new EventEmitter(), { postMessage: vi.fn(), kill: vi.fn() });
  fork.mockReturnValue(child);
});
const authority = {
  generation: 'host-generation',
  parent: '/native-selected',
  identity: 'device:inode',
};
it('sends one trusted command and returns its result before retiring the child', async () => {
  const input = { operationId: 'host-generated' };
  const pending = runProjectCreation('/private-profile', 'inspect', input, authority);
  child.emit('spawn');
  expect(child.postMessage).toHaveBeenCalledWith({ action: 'inspect', input, authority });
  child.emit('message', { state: 'committed', needsCleanup: false });
  child.emit('exit', 0);
  await expect(pending).resolves.toEqual({ state: 'committed', needsCleanup: false });
  expect(child.kill).toHaveBeenCalledTimes(1);
  expect(fork).toHaveBeenCalledTimes(1);
});
it('returns unknown after child death and never retries an uncertain write', async () => {
  const pending = runProjectCreation('/private-profile', 'create', {}, authority);
  child.emit('spawn');
  child.emit('exit', 1);
  await expect(pending).resolves.toEqual({ state: 'unknown', reason: 'unverified' });
  expect(fork).toHaveBeenCalledTimes(1);
  expect(child.kill).not.toHaveBeenCalled();
});
it('rejects an unclonable request without throwing from the spawn callback', async () => {
  child.postMessage.mockImplementation(() => {
    throw new Error('cannot clone');
  });
  const pending = runProjectCreation('/private-profile', 'create', {}, authority);
  expect(() => child.emit('spawn')).not.toThrow();
  await expect(pending).resolves.toEqual({ state: 'rejected', code: 'not-delivered' });
  expect(child.kill).toHaveBeenCalledTimes(1);
});
it('keeps an undelivered inspect distinct from an undelivered create', async () => {
  child.postMessage.mockImplementation(() => {
    throw new Error('cannot clone');
  });
  const pending = runProjectCreation('/private-profile', 'inspect', {}, authority);
  child.emit('spawn');
  await expect(pending).resolves.toEqual({ state: 'rejected', code: 'invalid-request' });
});
