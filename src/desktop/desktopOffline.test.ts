import { onlineManager, QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emitDesktopDomainEvent } from './desktopDomainEvents';
import { connectDesktopInvalidation, desktopQueryKeys as keys } from './desktopQueryKeys';

let client: QueryClient;
let disconnect: () => void;
const wasOnline = onlineManager.isOnline();

beforeEach(() => {
  onlineManager.setOnline(false);
  client = new QueryClient();
  disconnect = connectDesktopInvalidation(client);
  client.mount();
});
afterEach(() => {
  disconnect();
  client.unmount();
  client.clear();
  onlineManager.setOnline(wasOnline);
});

it('loads a local session before any connection and keeps remote queries paused', async () => {
  const remote = vi.fn(async () => 'remote');
  const remoteKey = ['remote', 'search'];
  const pending = client.fetchQuery({ queryKey: remoteKey, queryFn: remote });
  const keysToOpen = [
    keys.overview('s'),
    keys.location('s'),
    keys.languages('s'),
    keys.project('s'),
    keys.projectRead('s', 'm'),
    keys.unitNotes('s', 'm'),
    [...keys.assets('s'), 'catalog'],
    [...keys.session('s'), 'custom-reference'],
  ];
  const reads = keysToOpen.map((queryKey) =>
    client.fetchQuery({ queryKey, queryFn: async () => 'local' }),
  );
  try {
    expect(keysToOpen.map((key) => client.getQueryState(key)?.fetchStatus)).not.toContain('paused');
    expect(await Promise.all(reads)).toEqual(keysToOpen.map(() => 'local'));
    expect(client.getQueryState(remoteKey)?.fetchStatus).toBe('paused');
    expect(remote).not.toHaveBeenCalled();
  } finally {
    onlineManager.setOnline(true);
    await Promise.all([pending, ...reads]);
  }
  expect(remote).toHaveBeenCalledTimes(1);
});

it('refreshes the active read after a write, undo and redo offline without replaying on reconnect', async () => {
  const queryKey = keys.projectRead('s', 'm');
  let revision = 0;
  client.setQueryData(queryKey, revision);
  const read = vi.fn(async () => revision);
  const observer = new QueryObserver(client, { queryKey, queryFn: read, refetchOnMount: false });
  const stop = observer.subscribe(() => {});
  try {
    revision = 1;
    await client.refetchQueries({ queryKey: keys.projectReads('s') });
    expect(observer.getCurrentResult()).toMatchObject({ data: 1, fetchStatus: 'idle' });
    for (revision of [0, 1]) {
      await emitDesktopDomainEvent({ type: 'history.moved', sessionId: 's' });
      expect(observer.getCurrentResult()).toMatchObject({ data: revision, fetchStatus: 'idle' });
    }
    onlineManager.setOnline(true);
    await vi.waitFor(() => expect(client.isFetching()).toBe(0));
    expect(read).toHaveBeenCalledTimes(3);
  } finally {
    stop();
  }
});
