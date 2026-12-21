/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from '@testing-library/react';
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
  it('accepts a valid time without a text offset', () => {
    expect(splitOpen(unit)).toEqual({ ok: true });
  });
  it('says the playhead is outside before it says the cut is too close', () => {
    expect(splitOpen({ ...unit, timeMs: 2000 }).ok).toBe(false);
    expect(splitOpen({ ...unit, timeMs: 2000 })).toMatchObject({ reason: 'outside' });
    expect(splitOpen({ ...unit, timeMs: 5 })).toMatchObject({ reason: 'too-close' });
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

  it('directly splits a populated segment after preflight', async () => {
    const { result, desktopCall, reload } = mount({});
    await act(async () => {
      await result.current.ask('u', 'playhead');
    });
    expect(result.current.dialog).toBeNull();
    expect(desktopCall.mock.calls.map((call) => call[1])).toEqual([
      'units.splitPreview',
      'units.split',
    ]);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('splits empty text immediately and reloads', async () => {
    const { result, desktopCall, reload } = mount({ text: '' });
    await act(async () => {
      await result.current.ask('u', 'playhead');
    });
    expect(desktopCall).toHaveBeenCalledWith(
      's',
      'units.split',
      expect.objectContaining({ time: 500, baseline: 'base' }),
    );
    expect(result.current.dialog).toBeNull();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('does not submit a draft when splitting empty official text', async () => {
    const { result, desktopCall } = mount({
      text: '',
      draft: { unitId: textKey('tx', 'u'), text: '新的句子' },
    });
    await act(async () => {
      await result.current.ask('u', 'playhead');
    });
    expect(result.current.dialog).toBeNull();
    expect(desktopCall.mock.calls.map((call) => call[1])).toEqual([
      'units.splitPreview',
      'units.split',
    ]);
  });
});

it('ignores the caret and keeps linked spellings intact in untimed splits', async () => {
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
    expect(result.current.dialog).toBeNull();
    expect(desktopCall).toHaveBeenLastCalledWith('s', 'units.split', {
      unitId: 'u',
      baseline: 'basis',
      operationId: expect.any(String),
    });
  } finally {
    row.remove();
    cleanup();
  }
});
