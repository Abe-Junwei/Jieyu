// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { useManuscriptName } from './useManuscriptName';

beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
});

function mount(protectedSource = false) {
  const pending: Array<{ resolve: (value: unknown) => void; reject: (reason: Error) => void }> = [];
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
  };
  const hook = renderHook(
    (id: string) =>
      useManuscriptName(host, 'session', {
        asset: { id, display_name: id + '.wav' },
        sensitivity: protectedSource ? { identity: true } : undefined,
      } as AssetCatalogItem),
    {
      initialProps: 'first',
      wrapper: ({ children }) => <LocaleProvider locale="en-US">{children}</LocaleProvider>,
    },
  );
  return { ...hook, pending };
}
it('discards late source suggestions and keeps edits through a failed lookup and retry', async () => {
  const { pending, result, rerender } = mount();
  await waitFor(() => expect(pending).toHaveLength(1));
  act(() => result.current.onSourceChange());
  rerender('second');
  await waitFor(() => expect(pending).toHaveLength(2));
  await act(async () => pending[1]!.resolve({ name: 'Second-01', sourceName: 'Second.wav' }));
  act(() => result.current.setName('Mine'));
  await act(async () => pending[0]!.resolve({ name: 'First', sourceName: 'First.wav' }));
  expect(result.current).toMatchObject({ name: 'Mine', sourceName: 'Second.wav', pending: true });
  await waitFor(() => expect(pending).toHaveLength(3));
  await act(async () => pending[2]!.reject(Error('offline')));
  expect(result.current).toMatchObject({ name: 'Mine', retry: true, intent: undefined });
  act(() => result.current.refresh());
  await waitFor(() => expect(pending).toHaveLength(4));
  await act(async () => pending[3]!.resolve({ name: 'Mine', sourceName: 'New.wav' }));
  expect(result.current).toMatchObject({
    name: 'Mine',
    sourceName: 'New.wav',
    changed: false,
    intent: { mode: 'manual', sourceName: 'New.wav' },
  });
});
it('never seeds the form from a protected recording before preview returns', async () => {
  const { result, pending } = mount(true);
  expect(result.current.name).toBe('');
  expect(result.current.sourceName).not.toContain('first');
  await waitFor(() => expect(pending).toHaveLength(1));
  await act(async () => pending[0]!.resolve({ name: '', sourceName: null }));
  expect(result.current).toMatchObject({
    name: '',
    intent: { mode: 'suggested', sourceName: null },
  });
  expect(result.current.sourceName ?? '').not.toContain('first');
});
it('clears an old prefilled label when the transaction reports changed visibility', async () => {
  const { result, pending } = mount();
  await waitFor(() => expect(pending).toHaveLength(1));
  await act(async () => pending[0]!.resolve({ name: 'first', sourceName: 'first.wav' }));
  expect(result.current).toMatchObject({
    name: 'first',
    intent: { mode: 'suggested', sourceName: 'first.wav' },
  });
  act(() => result.current.refresh(true));
  expect(result.current).toMatchObject({
    name: '',
    intent: undefined,
    changed: false,
    pending: true,
  });
  await waitFor(() => expect(pending).toHaveLength(2));
  await act(async () => pending[1]!.resolve({ name: '', sourceName: null }));
  expect(result.current).toMatchObject({
    name: '',
    intent: { mode: 'suggested', sourceName: null },
    changed: true,
  });
  expect(result.current.sourceName ?? '').not.toContain('first');
});
