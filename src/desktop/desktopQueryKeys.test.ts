import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it } from 'vitest';
import { emitDesktopDomainEvent } from './desktopDomainEvents';
import {
  connectDesktopInvalidation,
  desktopInvalidationsFor,
  desktopQueryKeys,
} from './desktopQueryKeys';

const cleanups: (() => void)[] = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

function connectedClient(): QueryClient {
  const client = new QueryClient();
  cleanups.push(connectDesktopInvalidation(client));
  cleanups.push(() => client.clear());
  return client;
}

const saved = {
  type: 'unit.textSaved',
  sessionId: 's1',
  manuscriptId: 'm1',
  unitId: 'u1',
} as const;

describe('desktopQueryKeys', () => {
  it('maps a saved text to the project reads of that session only', () => {
    expect(desktopInvalidationsFor(saved)).toEqual([
      ['desktop', 's1', 'projectRead'],
      ['desktop', 's1', 'overview'],
    ]);
  });

  it('marks every manuscript read of the session stale and leaves other sessions alone', async () => {
    const client = connectedClient();
    client.setQueryData(desktopQueryKeys.projectRead('s1', 'm1'), 'a');
    client.setQueryData(desktopQueryKeys.projectRead('s1', 'm2'), 'b');
    client.setQueryData(desktopQueryKeys.projectRead('s2', 'm1'), 'c');
    client.setQueryData(desktopQueryKeys.overview('s1'), 'overview-a');
    client.setQueryData(desktopQueryKeys.overview('s2'), 'overview-b');

    await emitDesktopDomainEvent(saved);

    const stale = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated;
    expect(stale(desktopQueryKeys.projectRead('s1', 'm1'))).toBe(true);
    expect(stale(desktopQueryKeys.projectRead('s1', 'm2'))).toBe(true);
    expect(stale(desktopQueryKeys.projectRead('s2', 'm1'))).toBe(false);
    expect(stale(desktopQueryKeys.overview('s1'))).toBe(true);
    expect(stale(desktopQueryKeys.overview('s2'))).toBe(false);
  });

  it.each(['project.metadataSaved', 'history.moved'] as const)(
    'refreshes the asset catalog after %s in its own session only',
    async (type) => {
      const client = connectedClient();
      client.setQueryData(desktopQueryKeys.assets('s1'), ['old']);
      client.setQueryData(desktopQueryKeys.assets('s2'), ['other']);
      await emitDesktopDomainEvent({ type, sessionId: 's1' });
      expect(client.getQueryState(desktopQueryKeys.assets('s1'))?.isInvalidated).toBe(true);
      expect(client.getQueryState(desktopQueryKeys.assets('s2'))?.isInvalidated).toBe(false);
    },
  );

  it('stops invalidating after disconnect', async () => {
    const client = new QueryClient();
    const disconnect = connectDesktopInvalidation(client);
    client.setQueryData(desktopQueryKeys.projectRead('s1', 'm1'), 'a');
    disconnect();

    await emitDesktopDomainEvent(saved);

    expect(client.getQueryState(desktopQueryKeys.projectRead('s1', 'm1'))?.isInvalidated).toBe(
      false,
    );
    client.clear();
  });

  it('keeps every desktop key under its session prefix', () => {
    expect(desktopQueryKeys.projectRead('s1', null).slice(0, 2)).toEqual(
      desktopQueryKeys.session('s1'),
    );
  });
});
