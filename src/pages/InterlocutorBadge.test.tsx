// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { featureFlags } from '../ai/config/featureFlags';
import { TimelineSegmentPeople } from '../components/TimelineSegmentRecordMarks';
import { ToastProvider } from '../contexts/ToastContext';
import { useDesktopTranscriptionLaneController } from './useDesktopTranscriptionLaneController';
vi.mock('../i18n', async (o) => ({
  ...(await o<typeof import('../i18n')>()),
  useLocale: () => 'zh-CN',
}));
const saved = {
  desktopInterlocutorsEnabled: featureFlags.desktopInterlocutorsEnabled,
  desktopLayerRecordsEnabled: featureFlags.desktopLayerRecordsEnabled,
  desktopTranscriptionBatchEditingEnabled: featureFlags.desktopTranscriptionBatchEditingEnabled,
};
afterEach(() => {
  cleanup();
  Object.assign(featureFlags, saved);
});
function setup(enabled = true, stale = false) {
  Object.assign(featureFlags, {
    desktopInterlocutorsEnabled: enabled,
    desktopLayerRecordsEnabled: true,
    desktopTranscriptionBatchEditingEnabled: true,
  });
  const people = ['Ada', 'Beth', 'Cindy'].map((id, i) => ({
    id,
    code: 'P00' + (i + 1),
    name: id,
    updatedAt: 's',
    profileRevision: 1,
    revisions: {},
  }));
  let unit = {
    id: 'u',
    speakerId: 'Ada',
    audience: 'everyone' as string | null,
    recipientIds: [] as string[],
    updatedAt: 'a',
    startMs: 0,
    endMs: 1000,
  };
  const writes: Record<string, unknown>[] = [];
  const layer = () => [{ id: 'l', contentType: 'transcription', units: [unit] }];
  const desktopCall = async (_session: string, method: string, request: unknown) => {
    if (method === 'speakers.list') return people;
    if (method === 'units.inspectEdit') return { status: 'not-submitted' };
    if (method !== 'speakers.assign') return [];
    const args = request as Record<string, unknown>;
    writes.push(args);
    if (stale && writes.length === 1) {
      unit = { ...unit, audience: null, recipientIds: ['Beth'], updatedAt: 'external' };
      throw Error('speaker assignment is stale');
    }
    const ids = args.recipientIds as string[];
    if (ids.includes('Ada')) throw Error('speaker recipient conflict');
    unit = {
      ...unit,
      recipientIds: [...unit.recipientIds, ...ids],
      audience: args.audience as string | null,
      updatedAt: String(writes.length),
    };
    return [unit];
  };
  function Harness() {
    const [layers, set] = useState(layer);
    const lane = useDesktopTranscriptionLaneController({
      desktopCall,
      sessionId: 'session',
      manuscriptId: 'm',
      selectedUnitId: 'u',
      selectUnit: vi.fn(),
      layers,
      refresh: async () => set(layer()),
    });
    const card = lane.metadata.paint('u', 'l');
    return (
      <>
        <TimelineSegmentPeople
          locale="zh-CN"
          speaker={undefined}
          recipientLabel={card.recipientLabel}
          onOpenRecord={card.onOpenRecord}
        />
        {lane.dialog}
      </>
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <Harness />
      </ToastProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: /受话人/ }));
  return writes;
}
const check = (name: RegExp) => screen.getByRole('menuitemcheckbox', { name });
it('opens the shared picker from the badge, clears an active range, keeps multiple choices and restores focus after cancelling a conflict', async () => {
  const writes = setup();
  await waitFor(() => expect(check(/全体/).getAttribute('aria-disabled')).toBe('false'));
  expect(check(/全体/).getAttribute('aria-checked')).toBe('true');
  fireEvent.click(check(/全体/));
  await waitFor(() => expect(check(/全体/).getAttribute('aria-checked')).toBe('false'));
  expect(writes[0]).toMatchObject({ audience: null, recipientIds: [] });
  for (const name of [/Beth/, /Cindy/]) {
    await waitFor(() => expect(check(name).getAttribute('aria-disabled')).toBe('false'));
    fireEvent.click(check(name));
    await waitFor(() => expect(check(name).getAttribute('aria-checked')).toBe('true'));
  }
  expect(screen.getByRole('button', { name: /Beth, Cindy/ })).toBeTruthy();
  await waitFor(() => expect(check(/Ada/).getAttribute('aria-disabled')).toBe('false'));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Ada' } });
  fireEvent.click(check(/Ada/));
  await screen.findByText('将Ada改为受话人？');
  fireEvent.click(screen.getByText('取消'));
  await waitFor(() => expect(document.activeElement).toBe(check(/Ada/)));
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('Ada');
  expect(writes).toHaveLength(4);
});
it('keeps the old badge dialog when the feature is disabled', async () => {
  setup(false);
  expect(await screen.findByRole('dialog')).toBeTruthy();
  expect(screen.queryByRole('searchbox')).toBeNull();
});
it('reloads the external change and only submits on explicit reselection with a fresh basis', async () => {
  const writes = setup(true, true);
  await waitFor(() => expect(check(/Cindy/).getAttribute('aria-disabled')).toBe('false'));
  fireEvent.click(check(/Cindy/));
  const badge = await screen.findByRole('button', { name: /受话人.*Beth/ });
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(writes).toHaveLength(1);
  fireEvent.click(badge);
  expect(check(/Beth/).getAttribute('aria-checked')).toBe('true');
  fireEvent.click(check(/Cindy/));
  await screen.findByRole('button', { name: /Beth, Cindy/ });
  expect(writes).toHaveLength(2);
  expect(writes[1]!.assignmentBasis).not.toEqual(writes[0]!.assignmentBasis);
});
