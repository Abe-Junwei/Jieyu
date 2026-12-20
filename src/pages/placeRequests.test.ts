import { afterEach, expect, it, vi } from 'vitest';
import { placeRequests } from './placeRequests';

afterEach(() => {
  vi.useRealTimers();
});

it('drops stale replies and sends only the last queued point after the shared cooldown', async () => {
  vi.useFakeTimers();
  const requests = placeRequests();
  const received: string[] = [];
  const send = vi.fn(async (name: string) => name);
  const run = (name: string) =>
    requests.run(
      () => send(name),
      (value) => received.push(value),
      () => {
        throw new Error('unexpected failure');
      },
    );
  run('old');
  run('intermediate');
  run('latest');
  await vi.advanceTimersByTimeAsync(1199);
  expect(received).toEqual([]);
  expect(send.mock.calls).toEqual([['old']]);
  await vi.advanceTimersByTimeAsync(1);
  expect(received).toEqual(['latest']);
  expect(send.mock.calls).toEqual([['old'], ['latest']]);
});

it('cancelling ignores in-flight errors and prevents a queued coordinate from leaving', async () => {
  vi.useFakeTimers();
  const requests = placeRequests();
  const send = vi.fn(async () => {
    throw new Error('offline');
  });
  const update = vi.fn();
  requests.run(send, update, update);
  requests.run(send, update, update);
  requests.cancel();
  await vi.runAllTimersAsync();
  expect(send).toHaveBeenCalledTimes(1);
  expect(update).not.toHaveBeenCalled();
});
