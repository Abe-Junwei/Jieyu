/** @vitest-environment jsdom */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { callDesktopFixture as callDesktopSession } from '../test/desktopLayerFixture';
import {
  closeDesktopSession,
  openDesktopSession,
  resetDesktopSessions,
} from '../db/desktop/projectSession';
import { ToastProvider } from '../contexts/ToastContext';
import {
  DesktopTranscriptionMergeDialog,
  keptOnFullestRow,
  type MergeClipView,
} from './DesktopTranscriptionMergeDialog';
import {
  mergeBody,
  mergeTargetIds,
  nextMergeId,
  type MergeSourceUnit,
  type MergeUnit,
} from './desktopTranscriptionMerge';
import { useDesktopTranscriptionMergeController } from './useDesktopTranscriptionMergeController';

const pair: MergeUnit[] = [
  { id: 'a', startMs: 0, endMs: 1000, speakerId: 's' },
  { id: 'b', startMs: 2000, endMs: 3000, speakerId: 's' },
  { id: 'c', startMs: 1200, endMs: 1500, speakerId: 'other' },
];

const preview = {
  keepId: 'a',
  removeId: 'b',
  gapMs: 1000,
  noteCount: 2,
  separator: ' ',
  baseline: 'hash',
  earlier: [],
  later: [],
};

it('clears an active filter before opening a merge', async () => {
  const clearFilter = vi.fn();
  const rendered = renderHook(
    (props: { active: boolean; revision: number }) =>
      useDesktopTranscriptionMergeController({
        locale: 'zh-CN',
        sessionId: 's',
        units: pair,
        selectedUnitId: 'a',
        textLayerId: 'layer',
        viewRevision: props.revision,
        textOf: () => 'a',
        prepareText: async () => true,
        desktopCall: calls,
        reload: async () => undefined,
        filterActive: props.active,
        clearFilter,
      }),
    { wrapper: ToastProvider, initialProps: { active: true, revision: 0 } },
  );
  await act(async () => {
    await rendered.result.current.ask('a');
  });
  expect(clearFilter).toHaveBeenCalledOnce();
  expect(calls).not.toHaveBeenCalled();
  rendered.rerender({ active: false, revision: 1 });
  await act(async () => {
    await Promise.resolve();
  });
  expect(calls).toHaveBeenCalled();
  calls.mockClear();
});

function Host(props: {
  text: string;
  units?: readonly MergeUnit[];
  selected?: string | null;
  selectedIds?: readonly string[];
  prepareText?: () => Promise<boolean>;
}) {
  const merge = useDesktopTranscriptionMergeController({
    locale: 'zh-CN',
    sessionId: 's',
    units: props.units ?? pair,
    selectedUnitId: props.selected === undefined ? 'a' : props.selected,
    ...(props.selectedIds === undefined ? {} : { selectedUnitIds: props.selectedIds }),
    textLayerId: 'layer',
    textOf: () => props.text,
    prepareText: props.prepareText ?? (async () => true),
    desktopCall: calls,
    reload: async () => undefined,
  });
  return (
    <div>
      <button type="button" onClick={() => void merge.ask('a')}>
        open
      </button>
      {merge.dialog}
    </div>
  );
}

const calls = vi.fn(
  async (sessionId: string, method: string, _args?: unknown): Promise<unknown> => {
    if (method === 'units.mergePreview') return preview;
    return { sessionId, method };
  },
);

function clip(id: string, layerId: string, fileId: string): MergeClipView {
  return { id, unitId: 'u', layerId, fileId };
}

describe('keptOnFullestRow', () => {
  it('counts each target row after dropping duplicate files', () => {
    const earlier = [clip('a1', 'oral', 'f1'), clip('a2', 'oral', 'f2'), clip('a3', 'voice', 'f3')];
    const later = [clip('b1', 'oral', 'f1'), clip('b2', 'oral', 'f4'), clip('b3', 'voice', 'f5')];
    expect(keptOnFullestRow(earlier, later, [])).toBe(3);
    expect(keptOnFullestRow(earlier, later, ['a2', 'b2'])).toBe(2);
  });
});

describe('mergeBody', () => {
  const key = (layerId: string, unitId: string) => `${layerId}\u001f${unitId}`;
  const units = [
    { id: 'a', text: '甲', draftText: '甲草稿' },
    { id: 'b', text: '乙', draftText: '乙未完成' },
  ];

  it('uses memory input, then a saved draft, then the body', () => {
    const memory = { unitId: key('layer', 'a'), text: '甲输入' };
    expect(mergeBody('layer', 'a', memory, units, key)).toBe('甲输入');
    expect(mergeBody('layer', 'b', memory, units, key)).toBe('乙未完成');
    expect(mergeBody('layer', 'b', null, [{ id: 'b', text: '乙' }], key)).toBe('乙');
    expect(mergeBody('layer', 'b', null, [{ id: 'b', text: '乙', draftText: '' }], key)).toBe('');
  });
});

describe('nextMergeId', () => {
  it('picks the next same speaker and allows another speaker in the gap', () => {
    expect(nextMergeId(pair, 'a')).toBe('b');
    expect(nextMergeId(pair, 'b')).toBeNull();
    expect(
      nextMergeId(
        [
          { ...pair[0]!, speakerId: null },
          { ...pair[1]!, speakerId: 's' },
        ],
        'a',
      ),
    ).toBeNull();
  });
});

it('does not cross an assigned speaker when merging unassigned segments', () => {
  const units = [
    { id: 'a', startMs: 0, endMs: 1000, speakerId: null },
    { id: 'b', startMs: 1000, endMs: 2000, speakerId: 'speaker' },
    { id: 'c', startMs: 2000, endMs: 3000, speakerId: null },
  ];
  expect(nextMergeId(units, 'a')).toBeNull();
  expect(
    nextMergeId(
      units.map((unit) => (unit.id === 'b' ? { ...unit, startMs: 500 } : unit)),
      'a',
    ),
  ).toBeNull();
  expect(mergeTargetIds(units, 'a', ['a', 'c'])).toEqual([]);
  const unassigned = units.map((unit) => ({ ...unit, speakerId: null }));
  expect(nextMergeId(unassigned, 'a')).toBe('b');
  expect(mergeTargetIds(unassigned, 'a', ['a', 'b', 'c'])).toEqual(['a', 'b', 'c']);
});

describe('merge dialog', () => {
  afterEach(() => {
    cleanup();
    calls.mockReset();
    calls.mockImplementation(async (sessionId: string, method: string) => {
      if (method === 'units.mergePreview') return preview;
      return { sessionId, method };
    });
  });

  it('never silently falls back to a pair when three targets are selected', () => {
    render(
      <ToastProvider>
        <Host text="甲" selectedIds={['a', 'b', 'c']} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    fireEvent.keyDown(window, { key: 'm', metaKey: true });
    expect(calls).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('waits for the editor save before capturing the merge baseline', async () => {
    let release: (saved: boolean) => void = () => undefined;
    const prepareText = () =>
      new Promise<boolean>((resolve) => {
        release = resolve;
      });
    render(
      <ToastProvider>
        <Host text="甲" prepareText={prepareText} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(calls).not.toHaveBeenCalled();
    await act(async () => {
      release(true);
    });
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('does not offer a merge when the editor cannot finish saving', async () => {
    render(
      <ToastProvider>
        <Host text="甲" prepareText={async () => false} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls).not.toHaveBeenCalled();
  });

  it('shows only relevant notices and always merges with a space', async () => {
    calls.mockImplementation(async (sessionId: string, method: string) => {
      if (method === 'units.mergePreview')
        return { ...preview, gapMs: 0, noteCount: 0, separator: 'custom' };
      return { sessionId, method };
    });
    render(
      <ToastProvider>
        <Host text="甲" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('input')).toBeNull();
    expect(dialog.querySelector('p')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '合并' }));
    await waitFor(() =>
      expect(calls.mock.calls.some((call) => call[1] === 'units.merge')).toBe(true),
    );
    expect(
      (calls.mock.calls.find((call) => call[1] === 'units.merge') as unknown[] | undefined)?.[2],
    ).toMatchObject({ separator: ' ' });
  });

  it('shows a gap and notes only when present', async () => {
    render(
      <ToastProvider>
        <Host text="甲" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(await screen.findByText('合并后将包含 1.000 秒空隙。')).toBeTruthy();
    expect(screen.getByText('2 条备注将保留。')).toBeTruthy();
  });

  it('finishes a committed merge after its IPC reply is lost, without submitting twice', async () => {
    calls.mockImplementation(async (_session, method) => {
      if (method === 'units.mergePreview') return preview;
      if (method === 'units.merge') throw new Error('reply lost after commit');
      if (method === 'units.inspectEdit') return { status: 'committed', result: { id: 'merged' } };
      throw new Error(`unexpected ${method}`);
    });
    render(
      <ToastProvider>
        <Host text="甲" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '合并' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(calls.mock.calls.filter((call) => call[1] === 'units.merge')).toHaveLength(1);
    expect(calls.mock.calls.some((call) => call[1] === 'units.inspectEdit')).toBe(true);
  });

  it('retries an unsubmitted merge with the same operation id and frozen payload', async () => {
    let attempts = 0;
    calls.mockImplementation(async (_session, method) => {
      if (method === 'units.mergePreview') return preview;
      if (method === 'units.merge' && attempts++ === 0) throw new Error('request lost');
      if (method === 'units.inspectEdit') return { status: 'not-submitted' };
      return { id: 'merged' };
    });
    render(
      <ToastProvider>
        <Host text="甲" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '合并' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const writes = calls.mock.calls.filter((call) => call[1] === 'units.merge');
    expect(writes).toHaveLength(2);
    expect(writes[0]?.[2]).toEqual(writes[1]?.[2]);
    expect(writes[0]?.[2]).toMatchObject({
      operationId: expect.any(String),
      separator: ' ',
      keepText: '甲',
      removeText: '甲',
    });
  });

  it('does not write when cancel is chosen', async () => {
    render(
      <ToastProvider>
        <Host text="甲" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByText('取消'));
    expect(calls.mock.calls.map((call) => call[1])).toEqual(['units.mergePreview']);
  });

  it('refreshes the open dialog after the text changes and submits the new text', async () => {
    const view = render(
      <ToastProvider>
        <Host text="甲" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    view.rerender(
      <ToastProvider>
        <Host text="甲乙" />
      </ToastProvider>,
    );
    await waitFor(() => {
      expect(calls.mock.calls.filter((call) => call[1] === 'units.mergePreview')).toHaveLength(2);
    });
    fireEvent.click(screen.getByRole('button', { name: '合并' }));
    await waitFor(() => {
      expect(calls.mock.calls.some((call) => call[1] === 'units.merge')).toBe(true);
    });
    const submitted = (
      calls.mock.calls.find((call) => call[1] === 'units.merge') as unknown[] | undefined
    )?.[2];
    expect(submitted).toMatchObject({
      textLayerId: 'layer',
      keepText: '甲乙',
      removeText: '甲乙',
    });
  });

  it('does not open from ⌘M when there is no next segment', () => {
    render(
      <ToastProvider>
        <Host text="甲" units={[pair[1]!]} selected="b" />
      </ToastProvider>,
    );
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'm', metaKey: true, bubbles: true }),
      );
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls).not.toHaveBeenCalled();
  });

  it('does not submit the old text when the editor changes during the preview', async () => {
    let release: (value: typeof preview) => void = () => undefined;
    let previews = 0;
    calls.mockImplementation(async (sessionId: string, method: string) => {
      if (method !== 'units.mergePreview') return { sessionId, method };
      previews += 1;
      if (previews === 1) return preview;
      if (previews === 2) {
        return new Promise<typeof preview>((resolve) => {
          release = resolve;
        });
      }
      return preview;
    });
    const view = render(
      <ToastProvider>
        <Host text="甲" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '合并' }));
    view.rerender(
      <ToastProvider>
        <Host text="甲乙" />
      </ToastProvider>,
    );
    await act(async () => {
      release(preview);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(
        calls.mock.calls.filter((call) => call[1] === 'units.mergePreview').length,
      ).toBeGreaterThan(2);
    });
    expect(calls.mock.calls.map((call) => call[1])).not.toContain('units.merge');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('does not merge when cancel arrives while the preview is still running', async () => {
    let release: (value: typeof preview) => void = () => undefined;
    let previews = 0;
    calls.mockImplementation(async (sessionId: string, method: string) => {
      if (method !== 'units.mergePreview') return { sessionId, method };
      previews += 1;
      if (previews === 1) return preview;
      return new Promise<typeof preview>((resolve) => {
        release = resolve;
      });
    });
    render(
      <ToastProvider>
        <Host text="甲" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '合并' }));
    fireEvent.click(screen.getByText('取消'));
    await act(async () => {
      release(preview);
      await Promise.resolve();
    });
    expect(calls.mock.calls.map((call) => call[1])).not.toContain('units.merge');
  });

  it('rejects a language change during the recording discard preview', async () => {
    const earlier = Array.from({ length: 6 }, (_, i) => clip('a' + i, 'oral', 'file' + i));
    let changed = false;
    calls.mockImplementation(async (_session, method, args) => {
      if (method !== 'units.mergePreview') return {};
      const discarding = (args as { discardAudioIds?: string[] }).discardAudioIds?.length;
      if (discarding) changed = true;
      return {
        ...preview,
        earlier,
        baseline: discarding ? 'new-mark-with-discard' : changed ? 'new-mark' : preview.baseline,
      };
    });
    render(
      <ToastProvider>
        <Host text="甲" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    fireEvent.click((await screen.findAllByRole('checkbox'))[0]!);
    fireEvent.click(screen.getByRole('button', { name: '合并' }));
    expect(
      await screen.findByText('语段已更改，本次合并未提交。请查看更新后的预览。'),
    ).toBeTruthy();
    expect(calls.mock.calls.map((call) => call[1])).not.toContain('units.merge');
    expect(screen.getAllByRole('checkbox')[0]).not.toBeChecked();
  });

  it('does not merge when the saved baseline no longer matches', async () => {
    let previews = 0;
    calls.mockImplementation(async (sessionId: string, method: string) => {
      if (method !== 'units.mergePreview') return { sessionId, method };
      previews += 1;
      return previews === 1 ? preview : { ...preview, baseline: 'changed' };
    });
    render(
      <ToastProvider>
        <Host text="甲" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '合并' }));
    expect(
      await screen.findByText('语段已更改，本次合并未提交。请查看更新后的预览。'),
    ).toBeTruthy();
    expect(calls.mock.calls.map((call) => call[1])).not.toContain('units.merge');
  });
});

it('merges empty content immediately without opening a dialog', async () => {
  calls.mockImplementation(async (sessionId: string, method: string) =>
    method === 'units.mergePreview'
      ? { ...preview, noteCount: 0, texts: [] }
      : { sessionId, method },
  );
  render(
    <ToastProvider>
      <Host text="" />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'open' }));
  await waitFor(() =>
    expect(calls.mock.calls.some((call) => call[1] === 'units.merge')).toBe(true),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('asks before merging empty text when matching segment records will be kept', async () => {
  cleanup();
  calls.mockClear();
  calls.mockImplementation(async (sessionId: string, method: string) =>
    method === 'units.mergePreview'
      ? { ...preview, noteCount: 0, texts: [], recordCount: 1, recordConflicts: [] }
      : { sessionId, method },
  );
  render(
    <ToastProvider>
      <Host text="" />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'open' }));
  expect(await screen.findByText('合并后保留值相同的语段记录。')).toBeTruthy();
  expect(calls.mock.calls.some((call) => call[1] === 'units.merge')).toBe(false);
});

it.each([null, 'speaker'])(
  'includes untimed and mixed selected runs in structural order (speaker=%s)',
  (speakerId) => {
    const units = [
      { id: 'b', sortOrder: 20, startMs: null, endMs: null, speakerId },
      { id: 'c', sortOrder: 30, startMs: 2000, endMs: 3000, speakerId },
      { id: 'a', sortOrder: 10, startMs: null, endMs: null, speakerId },
    ];
    expect(mergeTargetIds(units, 'a', ['b', 'a'])).toEqual(['a', 'b']);
    expect(mergeTargetIds(units, 'b', ['c', 'a', 'b'])).toEqual(['a', 'b', 'c']);
    expect(mergeTargetIds(units, 'a', ['a', 'c'])).toEqual([]);
  },
);

it('does not skip an assigned segment between untimed unassigned segments', () => {
  const units = [
    { id: 'a', sortOrder: 0, startMs: null, endMs: null, speakerId: null },
    { id: 'b', sortOrder: 1, startMs: null, endMs: null, speakerId: 'speaker' },
    { id: 'c', sortOrder: 2, startMs: null, endMs: null, speakerId: null },
  ];
  expect(mergeTargetIds(units, 'a')).toEqual([]);
  expect(mergeTargetIds(units, 'a', ['a', 'c'])).toEqual([]);
});

describe('empty mixed timed merge (#682)', () => {
  const roots: string[] = [];
  afterEach(() => {
    cleanup();
    resetDesktopSessions();
    for (const root of roots) rmSync(root, { recursive: true, force: true });
    roots.length = 0;
  });

  it('asks before dropping a stored interval and leaves both units unchanged on cancel', async () => {
    cleanup();
    const dir = mkdtempSync(join(tmpdir(), 'jieyu-empty-merge-'));
    roots.push(dir);
    writeFileSync(join(dir, 'a.wav'), '');
    const { sessionId } = openDesktopSession(dir, [dir]);
    const call = (method: string, args: unknown = {}) =>
      callDesktopSession(sessionId, method as never, args as never);
    const media = call('media.create', { relpath: 'a.wav', sha256: 'aa', duration: 8 }) as {
      id: string;
    };
    const manuscript = call('manuscripts.create', {
      title: { und: '文稿' },
      mediaId: media.id,
    }) as { id: string };
    const layer = call('layers.create', {
      manuscriptId: manuscript.id,
      key: 'tx',
      name: { zh: '转写' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    }) as { id: string };
    const left = call('units.create', {
      layerId: layer.id,
      startMs: 0,
      endMs: 1000,
      text: '',
    }) as MergeSourceUnit;
    const right = call('units.create', {
      layerId: layer.id,
      startMs: null,
      endMs: null,
      text: '',
    }) as MergeSourceUnit;
    const desktopCall = async (id: string, method: string, args: unknown) =>
      callDesktopSession(id, method as never, args as never);

    function Host() {
      const merge = useDesktopTranscriptionMergeController({
        locale: 'zh-CN',
        sessionId,
        units: [left, right],
        selectedUnitId: left.id,
        textLayerId: layer.id,
        textOf: () => '',
        prepareText: async () => true,
        desktopCall,
        reload: async () => undefined,
      });
      return (
        <div>
          <button type="button" onClick={() => void merge.ask(left.id)}>
            open
          </button>
          {merge.dialog}
        </div>
      );
    }

    render(
      <ToastProvider>
        <Host />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('合并会丢掉 00:00:00.000–00:00:01.000 这段时间。');
    fireEvent.click(screen.getByText('取消'));
    expect(screen.queryByRole('dialog')).toBeNull();

    const read = (id: string) => call('units.get', { id }) as MergeSourceUnit;
    expect(read(left.id)).toMatchObject({ id: left.id, startMs: 0, endMs: 1000, text: '' });
    expect(read(right.id)).toMatchObject({
      id: right.id,
      startMs: null,
      endMs: null,
      text: '',
    });
    closeDesktopSession(sessionId);
    const reopened = openDesktopSession(dir, [dir]);
    const again = (id: string) =>
      callDesktopSession(
        reopened.sessionId,
        'units.get' as never,
        { id } as never,
      ) as MergeSourceUnit;
    expect(again(left.id)).toMatchObject({ startMs: 0, endMs: 1000, text: '' });
    expect(again(right.id)).toMatchObject({ startMs: null, endMs: null, text: '' });
  });
});

it('merges without the retired asset-allocation controls', () => {
  const onConfirm = vi.fn();
  const dialog = (stale: boolean, unknown = false) => (
    <DesktopTranscriptionMergeDialog
      locale="en-US"
      sessionId="s"
      preview={preview}
      stale={stale}
      unknown={unknown}
      desktopCall={async () => null}
      onCancel={() => undefined}
      onConfirm={onConfirm}
    />
  );
  const { rerender } = render(dialog(false));
  expect(screen.queryByText('Additional restriction (optional)')).toBeNull();
  expect(screen.queryByText('Confirm these association details')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^Merge$/ }));
  expect(onConfirm).toHaveBeenCalledWith([], []);
  rerender(dialog(true));
  expect(screen.getByRole('button', { name: /^Merge$/ })).toBeDisabled();
  rerender(dialog(true, true));
  expect(screen.getByRole('button', { name: 'Check save result' })).toBeEnabled();
});
