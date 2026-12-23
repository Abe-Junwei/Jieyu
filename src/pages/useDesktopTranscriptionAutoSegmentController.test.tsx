// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { DesktopProjectRead } from '../app/desktopProjectReadPageAccess';
import {
  registerVadMediaBackend,
  type VadMediaBackendResult,
} from '../services/vad/VadMediaBackend';
import { useDesktopTranscriptionAutoSegmentController } from './useDesktopTranscriptionAutoSegmentController';

const { showToast } = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock('../contexts/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../services/vad/VadMediaBackend.browser', () => ({}));

const dates = { createdAt: '', updatedAt: '' };
const model: DesktopProjectRead = {
  manuscriptId: 'm',
  layerId: 'a',
  audioUrl: 'jieyu-media://local/a',
  manuscripts: [
    {
      id: 'm',
      title: {},
      assetId: 'source',
      mediaId: 'media',
      exportTimelineMode: null,
      tierRoles: {},
      lifecycleGeneration: 0,
      deletedAt: null,
      retainUntil: null,
      reminderShownAt: null,
      ...dates,
    },
  ],
  units: [],
  links: [],
  layers: [
    {
      id: 'a',
      manuscriptId: 'm',
      key: 'tx',
      name: {},
      tierType: 'time-aligned',
      contentType: 'transcription',
      units: [],
      points: [],
      sortOrder: 0,
      parentId: null,
      languageId: null,
      orthographyId: null,
      orthographyName: null,
      orthographyScriptTag: null,
      modality: 'text',
      laneHeight: null,
      displayFont: null,
      displayFontSize: null,
      displayBold: false,
      displayItalic: false,
      ...dates,
    },
  ],
};

const detected: VadMediaBackendResult = {
  engine: 'silero',
  durationSec: 3,
  segments: [{ start: 0.1254, end: 0.7505 }],
};

function setup() {
  const run = vi.fn().mockResolvedValue(detected);
  registerVadMediaBackend({ canProcess: () => true, run });
  const write = vi.fn().mockResolvedValue([{ id: 'new' }]);
  const desktopCall = async (_sessionId: string, method: string, args: unknown) => {
    if (method === 'media.list') return [{ id: 'media', duration: 3 }];
    if (method === 'units.autoSegment') return write(args);
    throw new Error(method);
  };
  const refresh = vi.fn().mockResolvedValue(undefined);
  const input = {
    sessionId: 'session',
    model,
    selectionPending: false,
    ready: true,
    playbackDuration: 3.1,
    desktopCall,
    refresh,
  };
  const hook = renderHook(useDesktopTranscriptionAutoSegmentController, { initialProps: input });
  return { ...hook, input, run, write, refresh };
}

beforeEach(() => showToast.mockReset());

it('drops an old result after leaving and coming back to the same layer', async () => {
  const { result, rerender, input, run, write } = setup();
  let respond: (answer: VadMediaBackendResult) => void = () => undefined;
  run.mockImplementation(
    () =>
      new Promise<VadMediaBackendResult>((resolve) => {
        respond = resolve;
      }),
  );
  act(() => result.current.run());
  await waitFor(() => expect(run).toHaveBeenCalledOnce());
  act(() => result.current.run());
  rerender({ ...input, selectionPending: true });
  rerender(input);
  await act(async () => respond(detected));
  expect(run).toHaveBeenCalledOnce();
  expect(write).not.toHaveBeenCalled();
  expect(result.current.busy).toBe(false);
});

it('sends the stored media basis in whole milliseconds and does not rewrite after a failed reload', async () => {
  const { result, run, refresh, write } = setup();
  refresh.mockRejectedValueOnce(new Error('reload failed'));
  act(() => result.current.run());
  await waitFor(() =>
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/were saved|已保存/), 'error', 0),
  );
  expect(run).toHaveBeenCalledWith(
    expect.objectContaining({ durationSec: 3.1 }),
    expect.anything(),
  );
  expect(write).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      mediaId: 'media',
      durationMs: 3000,
      engine: 'silero',
      candidates: [{ startMs: 125, endMs: 751 }],
    }),
  );
});

it('cancels while detecting and drops a late result without saving', async () => {
  const { result, run, write } = setup();
  let respond!: (answer: VadMediaBackendResult) => void;
  run.mockImplementation(
    () =>
      new Promise<VadMediaBackendResult>((resolve) => {
        respond = resolve;
      }),
  );
  act(() => result.current.run());
  await waitFor(() => expect(run).toHaveBeenCalledOnce());
  expect(result.current.cancellable).toBe(true);
  act(() => result.current.cancel());
  expect(run.mock.calls[0]?.[1].signal.aborted).toBe(true);
  await act(async () => respond(detected));
  expect(write).not.toHaveBeenCalled();
  expect(result.current.busy).toBe(false);
});
