vi.mock('../contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DesktopProjectRead } from '../app/desktopProjectReadPageAccess';
import { useDesktopUntimedCommands } from './useDesktopUntimedCommands';
const flags = vi.hoisted(() => ({ desktopTranscriptionUntimedEnabled: true }));
vi.mock('../ai/config/featureFlags', () => ({ featureFlags: flags }));
afterEach(cleanup);
const model = {
  manuscriptId: 'ms',
  layerId: 'ly',
  manuscripts: [],
  links: [],
  units: [],
  audioUrl: null,
  layers: [{ id: 'ly', tierType: 'time-aligned', modality: 'text', units: [] }],
} as unknown as DesktopProjectRead;
const call = vi.fn(),
  refresh = vi.fn(),
  committed = vi.fn();
function Harness(props: {
  revision?: number;
  model?: DesktopProjectRead | null;
  selectedIds?: string[];
  hasAudio?: boolean;
  attachRecording?: () => void;
  detachRecording?: () => void;
}) {
  const c = useDesktopUntimedCommands({
    locale: 'en-US',
    sessionId: 'session',
    model: props.model === undefined ? model : props.model,
    ...(props.hasAudio === undefined ? {} : { hasAudio: props.hasAudio }),
    ...(props.attachRecording ? { attachRecording: props.attachRecording } : {}),
    ...(props.detachRecording ? { detachRecording: props.detachRecording } : {}),
    desktopCall: call,
    selectedIds: props.selectedIds ?? [],
    revision: props.revision ?? 0,
    refresh,
    leave: (go) => go(),
    restoreAll: () => undefined,
    prepareText: async () => true,
    committedText: committed,
    selectManuscript: () => undefined,
  });
  return (
    <>
      {c.controls}
      {c.dialog}
      <button onClick={() => void c.next('ly', 'unit', 'new\nbody', 'old')}>Enter next</button>
    </>
  );
}
beforeEach(() => {
  flags.desktopTranscriptionUntimedEnabled = true;
  call.mockReset();
  refresh.mockReset().mockResolvedValue(undefined);
  committed.mockReset();
});
it('shows only current manuscript actions, retaining them after recording attachment', () => {
  const attach = vi.fn();
  const detach = vi.fn();
  const view = render(<Harness model={null} attachRecording={attach} detachRecording={detach} />);
  expect(screen.queryByRole('group', { name: 'Manuscript' })).toBeNull();
  view.rerender(<Harness hasAudio={false} attachRecording={attach} detachRecording={detach} />);
  expect(
    screen.getByRole('button', { name: 'New text manuscript' }).querySelector('svg'),
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Manuscript' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Attach recording' }));
  expect(attach).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: 'Change recording' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Unlink recording' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Paste text' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Reorder paragraphs' })).toBeNull();
  view.rerender(<Harness hasAudio attachRecording={attach} detachRecording={detach} />);
  expect(screen.getByRole('group', { name: 'Manuscript' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Attach recording' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Change recording' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Unlink recording' }));
  expect(detach).toHaveBeenCalledOnce();
  view.rerender(<Harness model={{ ...model, layers: [] }} />);
  expect(screen.queryByRole('button', { name: 'Paste text' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Add paragraph' })).toBeNull();
});
it.each([
  { ids: ['a'], timed: false, otherParent: false, available: true },
  { ids: ['a', 'b'], timed: false, otherParent: false, available: true },
  { ids: ['a'], timed: true, otherParent: false, available: false },
  { ids: ['a', 'c'], timed: false, otherParent: false, available: false },
  { ids: ['a', 'b'], timed: false, otherParent: true, available: false },
])(
  'shows reorder only for a contiguous untimed selection: %j',
  ({ ids, timed, otherParent, available }) => {
    const selectedModel = {
      ...model,
      layers: [
        {
          ...model.layers[0],
          units: ['a', 'b', 'c'].map((id) => ({
            id,
            text: id,
            startMs: timed ? 0 : null,
            endMs: timed ? 100 : null,
            parentUnitId: otherParent && id === 'b' ? 'other' : null,
          })),
        },
      ],
    } as unknown as DesktopProjectRead;
    render(<Harness model={selectedModel} selectedIds={ids} />);
    expect(Boolean(screen.queryByRole('button', { name: 'Reorder paragraphs' }))).toBe(available);
  },
);
it('1b7 previews explicit paste before writing and preserves paragraph newlines', async () => {
  let bodies: string[] = [];
  call.mockImplementation(async (_session, method, input) => {
    if (method === 'units.untimedInsertPreview') return { baseline: 'base', afterId: null };
    if (method === 'units.createUntimed') {
      bodies = input.texts;
      return input.texts.map((text: string, i: number) => ({ id: String(i), layerId: 'ly', text }));
    }
    throw new Error(method);
  });
  render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: 'Paste text' }));
  await screen.findByRole('dialog');
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'one\nline\n\ntwo' } });
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  expect(bodies).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Create 2 paragraphs' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(bodies).toEqual(['one\nline', 'two']);
});
it('1b7 lost Enter reply keeps one operation ID and recovers without a second paragraph', async () => {
  const ids: string[] = [];
  let writes = 0;
  let inspectAvailable = false;
  call.mockImplementation(async (_session, method, input) => {
    if (method === 'units.saveAndNext') {
      ids.push(input.operationId);
      writes++;
      throw new Error('lost reply');
    }
    if (method === 'units.inspectEdit') {
      if (!inspectAvailable) throw new Error('offline');
      return { status: 'committed', result: [{ id: 'next', layerId: 'ly', text: '' }] };
    }
    throw new Error(method);
  });
  render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: 'Enter next' }));
  await screen.findByRole('alert');
  expect(committed).not.toHaveBeenCalled();
  inspectAvailable = true;
  // Recover via the same frozen action. The bridge request can be replayed but cannot create twice.
  call.mockImplementation(async (_session, method, input) => {
    if (method === 'units.saveAndNext') {
      ids.push(input.operationId);
      return [{ id: 'next', layerId: 'ly', text: '' }];
    }
    throw new Error(method);
  });
  fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
  await waitFor(() => expect(committed).toHaveBeenCalledOnce());
  expect(new Set(ids).size).toBe(1);
  expect(writes).toBe(1);
});
it('1b7 a committed paste with failed refresh closes its preview and reports readback failure', async () => {
  refresh.mockRejectedValue(new Error('read failed'));
  call.mockImplementation(async (_session, method) =>
    method === 'units.untimedInsertPreview'
      ? { baseline: 'base', afterId: null }
      : [{ id: 'one', layerId: 'ly' }],
  );
  render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: 'Paste text' }));
  await screen.findByRole('dialog');
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'one' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create 1 paragraphs' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(await screen.findByRole('alert')).toHaveTextContent(/saved|refresh|reload/i);
});
it('1b7 flag false hides new entry points and does not create on Enter', async () => {
  flags.desktopTranscriptionUntimedEnabled = false;
  render(<Harness />);
  expect(screen.queryByRole('button', { name: 'Paste text' })).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Enter next' })));
  expect(call).not.toHaveBeenCalled();
});

it('1b7 does not write Enter before the complete view is rendered and cancels a deferred command on manuscript change', async () => {
  const restore = vi.fn();
  let nextUnit = false;
  call.mockImplementation(async (_session, method) => {
    if (method === 'units.saveAndNext') {
      nextUnit = true;
      return [{ id: 'next', layerId: 'ly' }];
    }
    throw new Error(method);
  });
  function Deferred(props: { active: boolean; revision: number; manuscriptId: string }) {
    const c = useDesktopUntimedCommands({
      locale: 'en-US',
      sessionId: 'session',
      model: { ...model, manuscriptId: props.manuscriptId },
      desktopCall: call,
      selectedIds: [],
      revision: props.revision,
      filterActive: props.active,
      refresh,
      leave: (go) => go(),
      restoreAll: restore,
      prepareText: async () => true,
      committedText: committed,
      selectManuscript: () => undefined,
    });
    return (
      <>
        {c.controls}
        <button onClick={() => void c.next('ly', 'unit', 'new', 'old')}>Deferred Enter</button>
      </>
    );
  }
  const view = render(<Deferred active revision={0} manuscriptId="ms" />);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Deferred Enter' })));
  expect(nextUnit).toBe(false);
  expect(restore).toHaveBeenCalledOnce();
  view.rerender(<Deferred active={false} revision={1} manuscriptId="other" />);
  await act(async () => Promise.resolve());
  expect(nextUnit).toBe(false);
  view.rerender(<Deferred active revision={2} manuscriptId="ms" />);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Deferred Enter' })));
  view.rerender(<Deferred active={false} revision={3} manuscriptId="ms" />);
  await waitFor(() => expect(nextUnit).toBe(true));
});

it('1b7 explains an aligned-anchor reorder rejection and retains the frozen form for cancellation', async () => {
  const selected = {
    ...model,
    layers: [
      {
        ...model.layers[0],
        units: [
          { id: 'u', text: 'one', startMs: null, endMs: null, sortOrder: 0, parentUnitId: null },
        ],
      },
    ],
  } as unknown as DesktopProjectRead;
  call.mockImplementation(async (_session, method) => {
    if (method === 'units.reorderPreview') return { baseline: 'basis' };
    if (method === 'units.inspectEdit') return { status: 'not-submitted' };
    throw new Error(
      "Error invoking remote method 'desktop:call': Error: reorder crosses aligned anchor",
    );
  });
  render(<Harness model={selected} selectedIds={['u']} />);
  fireEvent.click(screen.getByRole('button', { name: 'Reorder paragraphs' }));
  await screen.findByRole('dialog');
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('cross an aligned segment');
  expect(screen.getByRole('combobox')).toBeEnabled();
  fireEvent.click(screen.getAllByRole('button', { name: 'Cancel' }).at(-1)!);
  expect(screen.queryByRole('dialog')).toBeNull();
});
