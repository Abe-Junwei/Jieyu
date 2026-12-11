/** @vitest-environment jsdom */
import type { ReactNode } from 'react';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { callDesktopFixture as callDesktopSession } from '../test/desktopLayerFixture';
import {
  openDesktopSession,
  closeDesktopSession,
  resetDesktopSessions,
  requireDesktopSession,
} from '../db/desktop/projectSession';
import { getUnit } from '../db/desktop/units';
import { ContextMenu } from '../components/ContextMenu';
import { ToastProvider } from '../contexts/ToastContext';
import { LocaleProvider } from '../i18n';
import { useDesktopTranscriptionMetadataController } from './useDesktopTranscriptionMetadataController';

const folders: string[] = [];
afterEach(() => {
  cleanup();
  resetDesktopSessions();
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
  folders.length = 0;
});

function setup() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-menu-'));
  folders.push(folder);
  const { sessionId } = openDesktopSession(folder, [folder]);
  const call = (method: string, args: unknown = {}) =>
    callDesktopSession(sessionId, method as never, args as never);
  const manuscript = call('manuscripts.create', { title: { und: 'Menu context' } }) as {
    id: string;
  };
  const layer = (
    key: string,
    contentType: string,
    hosts?: { hostLayerId: string; preferred: boolean }[],
  ) =>
    call('layers.create', {
      manuscriptId: manuscript.id,
      key,
      name: { und: key },
      tierType: hosts ? 'symbolic-association' : 'time-aligned',
      contentType,
      ...(hosts ? { hosts } : {}),
    }) as { id: string };
  const tx = layer('tx', 'transcription');
  const tr = layer('tr', 'translation', [{ hostLayerId: tx.id, preferred: true }]);
  const unit = call('units.create', { layerId: tx.id, startMs: 0, endMs: 1000, text: 'river' }) as {
    id: string;
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <LocaleProvider locale="en-US">
      <QueryClientProvider client={client}>
        <ToastProvider>{children}</ToastProvider>
      </QueryClientProvider>
    </LocaleProvider>
  );
  const input = {
    locale: 'en-US' as const,
    sessionId,
    manuscriptId: manuscript.id,
    enabled: true,
    desktopCall: async (_session: string, method: string, args: unknown) => call(method, args),
    selectedUnitIds: [unit.id],
    refresh: async () => undefined,
    layers: [tx, tr].map((row, index) => ({
      id: row.id,
      contentType: index ? 'translation' : 'transcription',
      modality: 'text',
      units: [{ id: unit.id, selfCertainty: null, textId: null }],
    })),
  };
  return { folder, sessionId, tx, tr, unit, input, wrapper };
}

it('wave metadata has no certainty while an empty translation writes only its own layer and survives reopen', async () => {
  const s = setup();
  const { result } = renderHook(() => useDesktopTranscriptionMetadataController(s.input), {
    wrapper: s.wrapper,
  });
  expect(result.current.metadata.items(s.unit.id).map((item) => item.label)).toEqual(['Add note']);
  const view = render(
    <ContextMenu
      x={1}
      y={1}
      items={result.current.metadata.items(s.unit.id, s.tr.id, [s.unit.id])}
      onClose={() => undefined}
    />,
  );
  fireEvent.mouseEnter(screen.getByRole('menuitem', { name: 'Certainty' }));
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Certain' }));
  await waitFor(() =>
    expect(getUnit(requireDesktopSession(s.sessionId).db, s.unit.id, s.tr.id)?.selfCertainty).toBe(
      'certain',
    ),
  );
  expect(
    getUnit(requireDesktopSession(s.sessionId).db, s.unit.id, s.tx.id)?.selfCertainty,
  ).toBeNull();
  view.unmount();
  cleanup();
  closeDesktopSession(s.sessionId);
  const reopened = openDesktopSession(s.folder, [s.folder]);
  expect(
    getUnit(requireDesktopSession(reopened.sessionId).db, s.unit.id, s.tr.id)?.selfCertainty,
  ).toBe('certain');
  expect(getUnit(requireDesktopSession(reopened.sessionId).db, s.unit.id, s.tx.id)?.text).toBe(
    'river',
  );
});

it('audio metadata does not expose text certainty and an incompatible batch cannot write a subset', () => {
  const s = setup();
  const input = {
    ...s.input,
    layers: s.input.layers.map((row) => ({ ...row, modality: 'audio' })),
  };
  const { result } = renderHook(() => useDesktopTranscriptionMetadataController(input), {
    wrapper: s.wrapper,
  });
  const items = result.current.metadata.items(s.unit.id, s.tx.id, [s.unit.id, 'missing']);
  expect(items.map((item) => item.label)).toEqual(['Add note']);
  expect(items[0]?.disabled).toBe(true);
  render(<ContextMenu x={1} y={1} items={items} onClose={() => undefined} />);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Add note' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(
    getUnit(requireDesktopSession(s.sessionId).db, s.unit.id, s.tx.id)?.selfCertainty,
  ).toBeNull();
});

it('holds metadata changes behind the existing draft leave gate', async () => {
  const s = setup();
  let proceed: (() => void) | undefined;
  const { result } = renderHook(
    () =>
      useDesktopTranscriptionMetadataController({
        ...s.input,
        beforeMetadata: (_ids, go) => {
          proceed = go;
        },
      }),
    { wrapper: s.wrapper },
  );
  const view = render(
    <ContextMenu
      x={1}
      y={1}
      items={result.current.metadata.items(s.unit.id, s.tx.id)}
      onClose={() => undefined}
    />,
  );
  fireEvent.mouseEnter(screen.getByRole('menuitem', { name: 'Certainty' }));
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Certain' }));
  expect(
    getUnit(requireDesktopSession(s.sessionId).db, s.unit.id, s.tx.id)?.selfCertainty,
  ).toBeNull();
  await act(async () => {
    proceed!();
  });
  await waitFor(() =>
    expect(getUnit(requireDesktopSession(s.sessionId).db, s.unit.id, s.tx.id)?.selfCertainty).toBe(
      'certain',
    ),
  );
  view.unmount();
  const Dialog = () => result.current.dialog;
  const dialog = render(<Dialog />, { wrapper: s.wrapper });
  act(() =>
    result.current.metadata.items(s.unit.id, s.tx.id).find((item) => item.label === 'Add note')!
      .onClick!(),
  );
  dialog.rerender(<Dialog />);
  expect(screen.queryByRole('dialog')).toBeNull();
  act(() => proceed!());
  dialog.rerender(<Dialog />);
  expect(screen.getByRole('dialog')).toBeTruthy();
});
