/** @vitest-environment jsdom */
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../contexts/ToastContext';
import { textKey } from './desktopTranscriptionTextKey';
import {
  splitOpen,
  useDesktopTranscriptionSplitController,
} from './useDesktopTranscriptionSplitController';

const unit = {
  timeMs: 500,
  startMs: 0,
  endMs: 1000,
  unitId: 'u',
  activeLayerId: 'tx',
  activeSource: '原文句子',
};

describe('splitOpen', () => {
  it('cuts the active layer at the editor caret', () => {
    expect(
      splitOpen({
        ...unit,
        caret: { layerId: 'tx', unitId: 'u', index: 2, source: '原文句子' },
      }),
    ).toEqual({ ok: true, textLayerId: 'tx', source: '原文句子', cutIndex: 2 });
  });

  it('keeps the whole active text on the left when this unit has no caret', () => {
    expect(splitOpen({ ...unit, caret: null })).toEqual({
      ok: true,
      textLayerId: 'tx',
      source: '原文句子',
      cutIndex: 4,
    });
  });

  it('uses the caret layer and its text, not the layer that became active later', () => {
    expect(
      splitOpen({
        ...unit,
        activeLayerId: 'tl',
        activeSource: '后来的层',
        caret: { layerId: 'tx', unitId: 'u', index: 1, source: '原文句子' },
      }),
    ).toEqual({ ok: true, textLayerId: 'tx', source: '原文句子', cutIndex: 1 });
  });

  it('says the playhead is outside before it says the cut is too close', () => {
    expect(splitOpen({ ...unit, timeMs: 2000, caret: null }).ok).toBe(false);
    expect(splitOpen({ ...unit, timeMs: 2000, caret: null })).toMatchObject({ reason: 'outside' });
    expect(splitOpen({ ...unit, timeMs: 5, caret: null })).toMatchObject({ reason: 'too-close' });
  });
});

const segment = { id: 'u', startTime: 0, endTime: 2, text: '原文句子' };

function mount(overrides: {
  text?: string;
  timed?: boolean;
  draft?: { unitId: string; text: string } | null;
  desktopCall?: ReturnType<typeof vi.fn>;
}) {
  const desktopCall =
    overrides.desktopCall ??
    vi.fn(async (_session: string, method: string) =>
      method === 'units.splitPreview'
        ? {
            baseline: 'base',
            layers: [
              {
                layerId: 'tx',
                name: {},
                body: overrides.text ?? segment.text,
                draft: overrides.draft?.text ?? null,
                baseBody: overrides.text ?? segment.text,
              },
            ],
          }
        : {},
    );
  const reload = vi.fn(async () => undefined);
  const rendered = renderHook(
    () =>
      useDesktopTranscriptionSplitController({
        locale: 'zh-CN',
        sessionId: 's',
        textLayerId: 'tx',
        units: [
          {
            ...segment,
            ...(overrides.text === undefined ? {} : { text: overrides.text }),
            ...(overrides.timed === undefined ? {} : { timed: overrides.timed }),
          },
        ],
        draft: overrides.draft ?? null,
        desktopCall: desktopCall as (
          sessionId: string,
          method: string,
          args: unknown,
        ) => Promise<unknown>,
        playheadSec: () => 0.5,
        reload,
      }),
    { wrapper: ToastProvider },
  );
  return { ...rendered, desktopCall, reload };
}

it('clears an active filter and previews the split only after the full view renders', async () => {
  const clearFilter = vi.fn();
  const desktopCall = vi.fn(async () => ({
    baseline: 'base',
    layers: [{ layerId: 'tx', name: {}, body: segment.text, draft: null, baseBody: segment.text }],
  }));
  const rendered = renderHook(
    (props: { active: boolean; revision: number }) =>
      useDesktopTranscriptionSplitController({
        locale: 'zh-CN',
        sessionId: 's',
        textLayerId: 'tx',
        viewRevision: props.revision,
        units: [segment],
        draft: null,
        desktopCall,
        playheadSec: () => 0.5,
        reload: async () => undefined,
        filterActive: props.active,
        clearFilter,
      }),
    { wrapper: ToastProvider, initialProps: { active: true, revision: 0 } },
  );
  await act(async () => {
    await rendered.result.current.ask('u', 'playhead');
  });
  expect(clearFilter).toHaveBeenCalledOnce();
  expect(desktopCall).not.toHaveBeenCalled();
  rendered.rerender({ active: false, revision: 1 });
  await act(async () => {
    await Promise.resolve();
  });
  expect(desktopCall).toHaveBeenCalledWith('s', 'units.splitPreview', { unitId: 'u', time: 500 });
});

describe('split ask', () => {
  afterEach(() => cleanup());

  it('previews even a single layer when it has text', async () => {
    const { result, desktopCall, reload } = mount({});
    await act(async () => {
      await result.current.ask('u', 'playhead');
    });
    expect(result.current.dialog).not.toBeNull();
    expect(desktopCall.mock.calls.map((call) => call[1])).toEqual(['units.splitPreview']);
    expect(reload).not.toHaveBeenCalled();
  });

  it('splits empty text immediately and reloads', async () => {
    const { result, desktopCall, reload } = mount({ text: '' });
    await act(async () => {
      await result.current.ask('u', 'playhead');
    });
    expect(desktopCall).toHaveBeenCalledWith(
      's',
      'units.split',
      expect.objectContaining({ time: 500, rawInput: '', cutIndex: 0 }),
    );
    expect(result.current.dialog).toBeNull();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('previews a draft even when the official text is empty', async () => {
    const { result, desktopCall } = mount({
      text: '',
      draft: { unitId: textKey('tx', 'u'), text: '新的句子' },
    });
    await act(async () => {
      await result.current.ask('u', 'playhead');
    });
    expect(result.current.dialog).not.toBeNull();
    expect(desktopCall.mock.calls.map((call) => call[1])).toEqual(['units.splitPreview']);
  });
});

it('1b7 untimed splitting uses the caret text layer and body, including a linked spelling longer than the host', async () => {
  const field = document.createElement('textarea');
  const row = document.createElement('div');
  row.dataset.layerId = 'tl';
  row.dataset.unitId = 'u';
  field.className = 'timeline-annotation-input';
  field.value = 'translated body';
  row.append(field);
  document.body.append(row);
  try {
    const desktopCall = vi.fn(async () => ({
      baseline: 'basis',
      layers: [
        { layerId: 'tx', name: { und: 'Source' }, body: 'abcd', draft: null, baseBody: null },
        {
          layerId: 'tl',
          name: { und: 'Translation' },
          body: 'translated body',
          draft: null,
          baseBody: null,
        },
      ],
    }));
    const { result } = mount({ text: 'abcd', timed: false, desktopCall });
    field.focus();
    field.setSelectionRange(7, 7);
    await act(async () => {
      await result.current.ask('u', 'playhead');
    });
    render(result.current.dialog);
    expect(screen.getAllByRole('spinbutton')[1]).toHaveValue(7);
    expect(screen.getAllByRole('spinbutton')[0]).toHaveValue(null);
  } finally {
    row.remove();
    cleanup();
  }
});
