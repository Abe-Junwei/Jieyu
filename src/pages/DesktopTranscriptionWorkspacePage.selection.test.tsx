/** @vitest-environment jsdom */
import type { ReactElement } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as windowing from './desktopTimeWindow';
import { LocaleProvider } from '../i18n';
import { DesktopPageRouter, resetDesktopPageRouters } from '../test/desktopPageRouter';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';

const readTextDraft = vi.fn(async () => null);
const saveText = vi.fn(async () => true);
const persistTextDraft = vi.fn(async () => undefined);
const selectManuscript = vi.fn();

const readState = vi.hoisted(() => {
  const base = () => ({
    manuscriptId: 'ms-1',
    manuscripts: [{ id: 'ms-1', title: { und: 'Story' }, timeMapping: null }],
    layers: [
      {
        id: 'layer-1',
        name: { zh: '转写' },
        contentType: 'transcription',
        tierType: 'time-aligned',
        units: [] as { id: string; startMs: number; endMs: number; text: string }[],
      },
    ] as {
      id: string;
      key?: string;
      name: Record<string, string>;
      contentType?: string;
      tierType?: string;
      sortOrder?: number;
      units: { id: string; startMs: number; endMs: number; text: string }[];
    }[],
    layerId: 'layer-1' as string | null,
    links: [] as {
      layerId: string;
      hostLayerId: string;
      isPreferred: boolean;
      sortOrder: number;
    }[],
    units: [
      { id: 'u-a', startMs: 0, endMs: 1000, text: 'alpha', speakerId: null as string | null },
      { id: 'u-b', startMs: 1000, endMs: 2000, text: 'beta', speakerId: null as string | null },
    ],
    audioUrl: 'blob:test-audio' as string | null,
  });
  return { model: base(), base };
});

vi.mock('./useDesktopProjectReadController', () => ({
  useDesktopProjectReadController: () => ({
    sessionId: 'session-1',
    model: readState.model,
    notes: [],
    projectTitle: 'Project',
    error: '',
    openFolder: vi.fn(),
    selectManuscript,
    saveText,
    persistTextDraft,
    discardTextDraft: vi.fn(async () => undefined),
    inspectTextSave: vi.fn(async () => 'saved'),
    readTextDraft,
    undoText: vi.fn(),
    refresh: vi.fn(async () => undefined),
    splitUnit: vi.fn(),
    mergeUnits: vi.fn(),
    moveBoundary: vi.fn(),
    saveMapping: vi.fn(),
    saveUnitNote: vi.fn(),
    saveTierNote: vi.fn(),
  }),
}));

import { desktopSegmentFrame, joinSeconds } from './desktopTranscriptionEdgeView';
import { DesktopTranscriptionWorkspacePage } from './DesktopTranscriptionWorkspacePage';

const sidePaneContents: unknown[] = [];
vi.mock('../contexts/AppSidePaneContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../contexts/AppSidePaneContext')>()),
  useRegisterAppSidePane: ({ content }: { content: unknown }) => {
    sidePaneContents.push(content);
  },
}));
vi.mock('wavesurfer.js', () => ({
  default: {
    create: vi.fn(() => ({
      on: vi.fn(),
      un: vi.fn(),
      load: vi.fn(() => Promise.resolve()),
      setVolume: vi.fn(),
      setPlaybackRate: vi.fn(),
      destroy: vi.fn(),
      getDecodedData: vi.fn(() => null),
      getDuration: vi.fn(() => 0),
      getCurrentTime: vi.fn(() => 0),
      isPlaying: vi.fn(() => false),
      zoom: vi.fn(),
      getScroll: vi.fn(() => 0),
      getWidth: vi.fn(() => 800),
    })),
  },
}));
vi.mock('wavesurfer.js/dist/plugins/regions.esm.js', () => ({
  default: { create: vi.fn(() => ({ on: vi.fn(), destroy: vi.fn(), clearRegions: vi.fn() })) },
}));

afterEach(() => {
  readState.model = readState.base();
  resetDesktopPageRouters();
  forgetOpenProjectSession();
  cleanup();
  readTextDraft.mockReset();
  saveText.mockClear();
  persistTextDraft.mockClear();
  selectManuscript.mockClear();
  delete (globalThis as { jieyuDesktop?: unknown }).jieyuDesktop;
});

function annotation(text: string): Element | null {
  return document.querySelector(`.timeline-annotation[title="${text}"]`);
}

function bodyInput(): HTMLInputElement {
  const input = document.querySelector('.timeline-annotation-input');
  if (!(input instanceof HTMLInputElement)) throw new Error('missing body input');
  return input;
}

function renderWorkspace(
  entry = '/transcription',
  desktopCall: (
    sessionId: string,
    method: string,
    args: unknown,
  ) => Promise<unknown> = async () => {
    throw new Error('unused');
  },
) {
  rememberOpenProjectSession('session-1');
  (globalThis as { jieyuDesktop?: unknown }).jieyuDesktop = {
    projectReadEnabled: true,
    chooseDesktopFolder: vi.fn(async () => ({ cancelled: true as const })),
    desktopCall: vi.fn((session: string, method: string, args: unknown) => {
      if (method === 'manuscripts.metadata.get')
        return Promise.resolve({
          objectLanguages: [{ languageId: 'test-language', orthographyId: null }],
          workingLanguages: [{ languageId: 'test-language', orthographyId: null }],
        });
      if (method === 'catalog.listLanguages')
        return Promise.resolve([{ id: 'test-language', name: { und: 'Test language' } }]);
      if (method === 'customFields.listDefinitions' || method === 'notes.list')
        return Promise.resolve([]);
      return desktopCall(session, method, args);
    }),
    desktopMediaUrl: vi.fn(async () => ({ url: '' })),
  };
  render(
    <LocaleProvider locale="zh-CN">
      <DesktopPageRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/" element={<div>home</div>} />
          <Route path="/transcription" element={<DesktopTranscriptionWorkspacePage />} />
        </Routes>
      </DesktopPageRouter>
    </LocaleProvider>,
  );
}

describe('desktopSegmentFrame', () => {
  const unit = { id: 'u', startTime: 1, endTime: 3, text: 'a' };

  it('uses pixels once the viewport is zoomed', () => {
    expect(desktopSegmentFrame(unit, 10, 0, 1, 50)).toEqual({ left: 50, width: 100 });
  });

  it('uses the full duration before a pixel width exists', () => {
    expect(desktopSegmentFrame(unit, 10, 0, 1, 0)).toEqual({ left: '10%', width: '20%' });
  });
});

describe('joinSeconds', () => {
  it('marks a shared boundary even when the pair is unsorted', () => {
    expect(
      joinSeconds([
        { startTime: 2.0004, endTime: 3 },
        { startTime: 1, endTime: 2.0004 },
      ]),
    ).toEqual([2.0004]);
  });

  it('skips a gap and a zero-length unit', () => {
    expect(
      joinSeconds([
        { startTime: 1, endTime: 1 },
        { startTime: 1, endTime: 2 },
        { startTime: 2.002, endTime: 3 },
      ]),
    ).toEqual([]);
  });
});

describe('DesktopTranscriptionWorkspacePage playback bar', () => {
  it('shows current time and duration after the volume control', () => {
    renderWorkspace();
    const bar = screen.getByTestId('desktop-playback-bar');
    const volume = bar.querySelector('.desktop-tx-volume');
    const readout = screen.getByTestId('desktop-playback-readout');
    expect(volume).toBeTruthy();
    expect(
      volume!.compareDocumentPosition(readout) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(readout.querySelector('.desktop-tx-readout__current')?.textContent).toBe('00:00:00.000');
    expect(readout.querySelector('.desktop-tx-readout__total')?.textContent).toMatch(/^\/ /);
  });
});

describe('DesktopTranscriptionWorkspacePage segment add-after plus', () => {
  it('offers the in-place plus for text-origin manuscripts, including after linking a recording', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    try {
      const base = readState.base();
      const textLayer = { ...base.layers[0]!, modality: 'text', units: base.units };
      const recording = { ...base.manuscripts[0]!, mediaId: 'media-1' };
      const unlinkedText = { ...recording, mediaId: null, textOrigin: true };
      const linkedText = { ...recording, textOrigin: true };
      const addAfter = { name: '在此段后添加句段' };

      readState.model = { ...base, manuscripts: [recording], layers: [textLayer] };
      renderWorkspace();
      expect(screen.getByText('alpha')).toBeTruthy();
      expect(screen.queryByRole('button', addAfter)).toBeNull();

      cleanup();
      readState.model = {
        ...base,
        audioUrl: null,
        manuscripts: [unlinkedText],
        layers: [textLayer],
      };
      renderWorkspace();
      expect(screen.getAllByRole('button', addAfter)).toHaveLength(2);

      cleanup();
      readState.model = { ...base, manuscripts: [linkedText], layers: [textLayer] };
      renderWorkspace();
      expect(screen.getAllByRole('button', addAfter)).toHaveLength(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('DesktopTranscriptionWorkspacePage selection (#550)', () => {
  it('does not report an editor failure when undo removed the preview row before refresh', async () => {
    readTextDraft.mockRejectedValueOnce(
      new Error("Error invoking remote method 'desktop:call': Error: unit is missing"),
    );
    renderWorkspace();
    fireEvent.click(screen.getByText('alpha'));
    expect(readTextDraft).toHaveBeenCalledWith('u-a', 'layer-1');
    await Promise.resolve();
    expect(screen.queryByText(/无法打开正文编辑/)).toBeNull();
  });

  it('discards a stale preview failure but reports a failed read of the current segment', async () => {
    let fail!: (error: Error) => void;
    readTextDraft.mockImplementationOnce(
      () =>
        new Promise<null>((_, reject) => {
          fail = reject;
        }),
    );
    renderWorkspace();
    fireEvent.click(screen.getByText('alpha'));
    expect(readTextDraft).toHaveBeenCalledWith('u-a', 'layer-1');
    fireEvent.click(screen.getByText('beta'));
    fail(new Error('read failed'));
    await Promise.resolve();
    expect(screen.queryByText(/无法打开正文编辑/)).toBeNull();
    expect(annotation('beta')?.classList.contains('timeline-annotation-selected')).toBe(true);
    readTextDraft.mockRejectedValueOnce(new Error('read failed'));
    fireEvent.click(screen.getByText('alpha'));
    expect(await screen.findByText(/无法打开正文编辑/)).toBeTruthy();
    expect(saveText).not.toHaveBeenCalled();
  });

  it('selects a segment from the read-only timeline without opening an inspector', () => {
    renderWorkspace();
    expect(screen.queryByRole('complementary', { name: '片段检查器' })).toBeNull();
    expect(screen.queryByText('Project')).toBeNull();
    expect(screen.getByTestId('desktop-playback-bar')).toBeTruthy();
    expect(document.querySelector('.transcription-wave-toolbar')).toBeNull();

    fireEvent.click(screen.getByText('alpha'));
    expect(annotation('alpha')?.classList.contains('timeline-annotation-selected')).toBe(true);
    expect(screen.getByRole('textbox', { name: '起点' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: '结束时间' })).toBeTruthy();
    expect(screen.queryByRole('complementary', { name: '片段检查器' })).toBeNull();

    fireEvent.click(screen.getByText('beta'));
    expect(annotation('beta')?.classList.contains('timeline-annotation-selected')).toBe(true);
    expect(annotation('alpha')?.classList.contains('timeline-annotation-selected')).toBe(false);
    expect(saveText).not.toHaveBeenCalled();
  });

  it('does not create units from drags before the timeline has a pixel scale', async () => {
    const calls: string[] = [];
    readState.model = { ...readState.base(), units: [] };
    renderWorkspace('/transcription', async (_sessionId, method) => {
      calls.push(method);
      if (method === 'units.readTimeDraft') return [];
      return null;
    });

    const waveform = screen.getByTestId('desktop-waveform');
    const track = document.querySelector('.desktop-tx-lane__track');
    if (!track) throw new Error('missing text track');
    for (const target of [waveform, track]) {
      fireEvent.pointerDown(target, { button: 0, clientX: 100, clientY: 20 });
      fireEvent.pointerMove(window, { clientX: 300, clientY: 20 });
      fireEvent.pointerUp(window, { clientX: 300, clientY: 20 });
    }

    expect(calls).not.toContain('units.create');
  });

  it('shows the empty state when no layer remains, and the button creates a transcription layer', async () => {
    const calls: string[] = [];
    readState.model = { ...readState.base(), layers: [], layerId: null, units: [] };
    renderWorkspace('/transcription', async (_sessionId, method) => {
      calls.push(method);
      if (method === 'layers.listDeleted') return [];
      if (method === 'layers.create') return { id: 'layer-new' };
      return null;
    });

    expect(screen.getByRole('heading', { name: '还没有转写层' })).toBeTruthy();
    expect(screen.getByText('新建一个转写层后，可以在波形上拖出句段。')).toBeTruthy();
    expect(document.querySelector('.desktop-tx-lane')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '新建转写层' }));
    await waitFor(() => expect(calls).toContain('layers.create'));
  });

  it('names the lane after the deep-linked layer and keeps that layer’s units', () => {
    readState.model = {
      ...readState.base(),
      layers: [
        { id: 'layer-tx', name: { zh: '转写' }, units: [] },
        { id: 'layer-tl', name: { zh: '翻译' }, units: [] },
      ],
      layerId: 'layer-tl',
      units: [{ id: 'u-tl', startMs: 0, endMs: 1000, text: '译文', speakerId: null }],
    };
    renderWorkspace('/transcription?manuscriptId=ms-1&layerId=layer-tl');
    const lane = screen.getByTestId('desktop-readonly-timeline');
    expect(lane.querySelector('.desktop-tx-band-label')?.textContent).toBe('翻译');
    expect(lane.textContent).not.toContain('转写');
    expect(screen.getByText('译文')).toBeTruthy();
    expect(screen.queryByText('alpha')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('keeps the transcription timeline when a secondary layer name is clicked', () => {
    readState.model = {
      ...readState.base(),
      layers: [
        {
          id: 'layer-1',
          name: { zh: '转写' },
          contentType: 'transcription',
          tierType: 'time-aligned',
          units: [],
        },
        {
          id: 'layer-tl',
          name: { zh: '翻译' },
          contentType: 'translation',
          tierType: 'symbolic-association',
          units: [{ id: 'u-a', startMs: 0, endMs: 1000, text: 'gloss-a' }],
        },
        {
          id: 'layer-rec',
          name: { zh: '口译' },
          contentType: 'transcription',
          tierType: 'symbolic-association',
          units: [{ id: 'u-a', startMs: 0, endMs: 1000, text: '' }],
        },
        {
          id: 'layer-2',
          name: { zh: '转写乙' },
          contentType: 'transcription',
          tierType: 'time-aligned',
          units: [],
        },
      ],
    };
    renderWorkspace();
    fireEvent.click(screen.getByText('翻译'));
    fireEvent.click(screen.getByText('口译'));
    expect(selectManuscript).not.toHaveBeenCalled();
    expect(screen.getByTestId('desktop-readonly-timeline').getAttribute('data-layer-id')).toBe(
      'layer-1',
    );
    expect(screen.getByText('alpha')).toBeTruthy();
    fireEvent.click(screen.getByText('转写乙'));
    expect(selectManuscript).toHaveBeenCalledTimes(1);
    expect(selectManuscript).toHaveBeenCalledWith('ms-1', 'layer-2');
  });

  it('keeps the first layer upward move disabled with its reason', () => {
    renderWorkspace();
    fireEvent.contextMenu(screen.getByText('转写'));
    fireEvent.click(screen.getByRole('button', { name: /^层$/ }));
    const up = screen.getByRole('menuitem', { name: '上移' });
    expect(up.getAttribute('aria-disabled')).toBe('true');
    expect(up.getAttribute('aria-description')).toBeTruthy();
    fireEvent.click(up);
    expect(screen.queryByText('这个依附层上还有正文，不能解除关联')).toBeNull();
  });

  it('marks a timed manuscript without audio so the stage rule stays off', () => {
    const model = readState.base();
    readState.model = {
      ...model,
      audioUrl: null,
      layers: model.layers.map((layer) => ({ ...layer, units: model.units })),
    };
    renderWorkspace();
    expect(document.querySelector('.desktop-tx-no-audio')).toBeNull();
    expect(screen.getByText('alpha')).toBeTruthy();
    expect(document.querySelector('.desktop-tx-workspace')?.classList.contains('is-no-audio')).toBe(
      true,
    );
  });

  it('keeps the replace-recording control when a linked media file is missing', () => {
    const model = readState.base();
    const linked = { ...model.manuscripts[0]!, mediaId: 'media-1', assetId: 'asset-1' };
    readState.model = {
      ...model,
      audioUrl: null,
      manuscripts: [linked],
      layers: model.layers.map((layer) => ({ ...layer, units: model.units })),
    };
    renderWorkspace();
    expect(screen.getByRole('button', { name: '关联新录音…' })).toBeTruthy();
  });

  it('replaces a deep-linked unit when another unit is clicked', () => {
    renderWorkspace('/transcription?manuscriptId=ms-1&layerId=layer-1&unitId=u-b');
    expect(annotation('beta')?.classList.contains('timeline-annotation-selected')).toBe(true);
    fireEvent.click(screen.getByText('alpha'));
    expect(annotation('alpha')?.classList.contains('timeline-annotation-selected')).toBe(true);
    expect(annotation('beta')?.classList.contains('timeline-annotation-selected')).toBe(false);
  });

  it.each([true, false])(
    'waits for a pending time draft before showing history (saved: %s)',
    async (success) => {
      const sent: string[] = [];
      let release = () => {};
      const saved = new Promise<void>((resolve) => {
        release = resolve;
      });
      try {
        renderWorkspace('/transcription', async (_s, method) => {
          if (method === 'units.readTimeDraft') return [];
          if (method === 'units.moveEdge' || method === 'units.putTimeDraft') {
            sent.push('move');
            await saved;
            if (!success) {
              sent.push('failed');
              throw new Error('draft write failed');
            }
            sent.push('saved');
          }
          if (method === 'history.readSummary') {
            sent.push('read');
            return { sessionId: 'session-1', scopeId: 'manuscript/ms-1', rows: [], scopes: [] };
          }
          return null;
        });
        fireEvent.click(screen.getByText('alpha'));
        const end = screen.getByRole('textbox', { name: '结束时间' });
        fireEvent.change(end, { target: { value: success ? '00:00:00.900' : '00:00:00.' } });
        fireEvent.blur(end);
        fireEvent.click(screen.getByRole('button', { name: /操作历史/ }));
        await waitFor(() => expect(sent).toContain('move'));
        release();
        if (!success) {
          await waitFor(() => expect(sent).toEqual(['move', 'failed']));
          expect(end).toHaveValue('00:00:00.');
          expect(screen.queryByRole('dialog', { name: '操作历史' })).toBeNull();
          return;
        }
        await screen.findByRole('dialog', { name: '操作历史' });
        await waitFor(() => expect(sent).toEqual(['move', 'saved', 'read']));
      } finally {
        release();
      }
    },
  );

  it('writes a finished end time on blur and keeps an unfinished one as a draft', async () => {
    const calls: { method: string; args: unknown }[] = [];
    renderWorkspace('/transcription', async (_sessionId, method, args) => {
      calls.push({ method, args });
      if (method === 'units.readTimeDraft') return [];
      return null;
    });
    fireEvent.click(screen.getByText('alpha'));
    const end = screen.getByRole('textbox', { name: '结束时间' });
    expect(end).toHaveValue('00:00:01.000');
    fireEvent.change(end, { target: { value: '00:00:01.500' } });
    expect(calls.some((call) => call.method === 'units.moveEdge')).toBe(false);
    fireEvent.blur(end);
    await waitFor(() => {
      expect(calls).toContainEqual({
        method: 'units.moveEdge',
        args: expect.objectContaining({ unitId: 'u-a', edge: 'end', time: 1500 }),
      });
    });
    await waitFor(() => expect(end).toHaveValue('00:00:01.000'));

    fireEvent.change(end, { target: { value: '00:00:01.' } });
    fireEvent.blur(end);
    await waitFor(() => {
      expect(calls.some((call) => call.method === 'units.putTimeDraft')).toBe(true);
    });
    expect(calls.filter((call) => call.method === 'units.moveEdge')).toHaveLength(1);
  });

  it('edits the selected body, restores it on escape, and saves a finished edit on blur', async () => {
    renderWorkspace();
    fireEvent.click(screen.getByText('alpha'));
    expect(document.querySelector('.timeline-annotation-input')).toBeNull();
    fireEvent.click(screen.getByText('alpha'));
    const input = await waitFor(bodyInput);
    expect(input.value).toBe('alpha');
    expect(document.activeElement).toBe(input);

    fireEvent.change(input, { target: { value: 'alpha!' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(document.querySelector('.timeline-annotation-input')).toBeNull();
    expect(screen.getByText('alpha')).toBeTruthy();
    expect(saveText).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('alpha'));
    const again = await waitFor(bodyInput);
    fireEvent.change(again, { target: { value: '' } });
    fireEvent.blur(again);
    await waitFor(() => {
      expect(saveText).toHaveBeenCalledWith(
        'u-a',
        '',
        expect.any(String),
        'layer-1',
        undefined,
        true,
        expect.objectContaining({ groupId: expect.any(String) }),
      );
    });
    expect(screen.queryByText('草稿已保存，尚未生效')).toBeNull();

    fireEvent.change(again, { target: { value: 'alpha beta' } });
    fireEvent.blur(again);
    await waitFor(() => {
      expect(saveText).toHaveBeenCalledWith(
        'u-a',
        'alpha beta',
        expect.any(String),
        'layer-1',
        undefined,
        true,
        expect.objectContaining({ groupId: expect.any(String) }),
      );
    });
  });

  it('saves on IME confirmation and guards leave', async () => {
    renderWorkspace();
    fireEvent.click(screen.getByText('alpha'));
    fireEvent.click(screen.getByText('alpha'));
    const input = await waitFor(bodyInput);
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: 'n' }, isComposing: true });
    expect(bodyInput()).toBe(input);
    expect(input.value).toBe('n');
    fireEvent.change(input, { target: { value: 'ni' }, isComposing: true });
    expect(bodyInput()).toBe(input);
    expect(input.value).toBe('ni');
    fireEvent.click(screen.getByText('beta'));
    expect(await screen.findByRole('dialog', { name: '正文还没保存' })).toBeTruthy();
    expect(saveText).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '留在这里' }));
    await waitFor(() => expect(document.activeElement).toBe(input));
    fireEvent.change(input, { target: { value: '你' }, isComposing: true });
    fireEvent.compositionEnd(input);
    await waitFor(() => {
      expect(saveText).toHaveBeenCalledWith(
        'u-a',
        '你',
        expect.any(String),
        'layer-1',
        undefined,
        true,
        expect.objectContaining({ groupId: expect.any(String) }),
      );
    });
  });

  it('edits a linked layer row’s own text and guards switching away from it', async () => {
    readState.model = {
      ...readState.base(),
      layerId: 'layer-1',
      layers: [
        { id: 'layer-1', name: { zh: '转写' }, units: [] },
        {
          id: 'layer-tl',
          name: { zh: '翻译' },
          sortOrder: 1,
          units: [{ id: 'u-a', startMs: 0, endMs: 1000, text: 'gloss-a' }],
        },
      ],
    };
    renderWorkspace();
    const row = document.querySelector('[data-layer-id="layer-tl"]');
    expect(row?.querySelector('.desktop-tx-band-label')?.textContent).toBe('翻译');
    fireEvent.click(screen.getByText('gloss-a'));
    expect(annotation('gloss-a')?.classList.contains('timeline-annotation-selected')).toBe(true);
    fireEvent.click(screen.getByText('gloss-a'));
    const input = await waitFor(bodyInput);
    expect(input.value).toBe('gloss-a');
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: 'gl' }, isComposing: true });
    fireEvent.click(screen.getByText('alpha'));
    expect(await screen.findByRole('dialog', { name: '正文还没保存' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '留在这里' }));
    await waitFor(() => expect(document.activeElement).toBe(input));
    fireEvent.compositionEnd(input);
    fireEvent.change(input, { target: { value: 'gloss A' } });
    fireEvent.blur(input);
    await waitFor(() => {
      expect(saveText).toHaveBeenCalledWith(
        'u-a',
        'gloss A',
        expect.any(String),
        'layer-tl',
        undefined,
        true,
        expect.objectContaining({ groupId: expect.any(String) }),
      );
    });
    expect(screen.getByText('alpha')).toBeTruthy();
  });

  it('moves the focus highlight from the main card to a linked layer row card', () => {
    readState.model = {
      ...readState.base(),
      layerId: 'layer-1',
      layers: [
        { id: 'layer-1', name: { zh: '转写' }, units: [] },
        {
          id: 'layer-tl',
          name: { zh: '翻译' },
          sortOrder: 1,
          units: [{ id: 'u-a', startMs: 0, endMs: 1000, text: 'gloss-a' }],
        },
      ],
    };
    renderWorkspace();
    const selectedClass = 'timeline-annotation-selected';
    fireEvent.click(screen.getByText('alpha'));
    expect(annotation('alpha')?.classList.contains(selectedClass)).toBe(true);
    fireEvent.click(screen.getByText('gloss-a'));
    expect(annotation('gloss-a')?.classList.contains(selectedClass)).toBe(true);
    expect(annotation('alpha')?.classList.contains(selectedClass)).toBe(false);
    fireEvent.click(screen.getByText('alpha'));
    expect(annotation('alpha')?.classList.contains(selectedClass)).toBe(true);
    expect(annotation('gloss-a')?.classList.contains(selectedClass)).toBe(false);
  });

  it('squeezes a layer to a strip from its menu and hands focus back to the main layer', async () => {
    window.localStorage.clear();
    readState.model = {
      ...readState.base(),
      layerId: 'layer-1',
      layers: [
        { id: 'layer-1', name: { zh: '转写' }, units: [] },
        {
          id: 'layer-tl',
          name: { zh: '翻译' },
          sortOrder: 1,
          units: [{ id: 'u-a', startMs: 0, endMs: 1000, text: 'gloss-a' }],
        },
      ],
    };
    renderWorkspace();
    fireEvent.click(screen.getByText('gloss-a'));
    const label = document.querySelector('[data-layer-id="layer-tl"] .desktop-tx-layer-label');
    fireEvent.contextMenu(label as Element);
    fireEvent.pointerDown(screen.getByRole('menuitem', { name: '收起该层' }));
    expect(screen.getByRole('menuitem', { name: '收起该层' })).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitem', { name: '收起该层' }));
    await waitFor(() => {
      expect(
        document.querySelector('.desktop-tx-layer-strip[data-layer-id="layer-tl"]'),
      ).toBeTruthy();
    });
    expect(screen.queryByText('gloss-a')).toBeNull();
    expect(annotation('alpha')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /展开/ }));
    expect(screen.getByText('gloss-a')).toBeTruthy();
  });

  it('explains why a duplicate voice layer cannot be created', async () => {
    renderWorkspace('/transcription', async (_session, method) => {
      if (method === 'recordings.createPair') throw new Error('recording pair already exists');
      if (method === 'units.inspectEdit') return { status: 'not-submitted' };
      return null;
    });
    fireEvent.contextMenu(document.querySelector('.desktop-tx-layer-label')!);
    fireEvent.click(screen.getByRole('button', { name: '新建层' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /^新建语音转写/ }));
    await waitFor(() =>
      expect(
        screen.getAllByText('此句段来源层已有对应的语音转写或口头翻译层，请使用已有层。').length,
      ).toBeGreaterThan(0),
    );
  });

  it('connects a flat orthography row to its owner without indenting its name', () => {
    window.localStorage.clear();
    const base = readState.base();
    readState.model = {
      ...base,
      layers: [
        { ...base.layers[0]!, units: base.units },
        {
          id: 'spelling',
          name: { zh: '正字法' },
          contentType: 'transcription',
          tierType: 'symbolic-association',
          units: base.units.map((unit) => ({ ...unit, text: '' })),
        },
      ],
      links: [{ layerId: 'spelling', hostLayerId: 'layer-1', isPreferred: true, sortOrder: 0 }],
    };
    renderWorkspace();
    const row = document.querySelector('.desktop-tx-lane[data-layer-id="spelling"]');
    const elbow = row?.querySelector<HTMLElement>('.tree-elbow');
    expect(elbow).toBeTruthy();
    expect(elbow?.style.getPropertyValue('--x')).toBe('14px');
    expect(elbow?.style.getPropertyValue('--w')).toBe('12px');
    expect(
      row?.querySelector<HTMLElement>('.desktop-tx-layer-label')?.style.getPropertyValue('--dot-x'),
    ).toBe('30px');
  });

  it('draws a tree line only for a linked layer and folds the host’s group', async () => {
    window.localStorage.clear();
    readState.model = {
      ...readState.base(),
      layerId: 'layer-1',
      layers: [
        { id: 'layer-1', name: { zh: '转写' }, units: [] },
        {
          id: 'layer-tl',
          name: { zh: '翻译' },
          sortOrder: 1,
          units: [{ id: 'u-a', startMs: 0, endMs: 1000, text: 'gloss-a' }],
        },
        { id: 'layer-loose', name: { zh: '备注' }, sortOrder: 2, units: [] },
      ],
      links: [{ layerId: 'layer-tl', hostLayerId: 'layer-1', isPreferred: true, sortOrder: 0 }],
    };
    renderWorkspace();
    const elbow = (id: string) => document.querySelector(`[data-layer-id="${id}"] .tree-elbow`);
    expect(elbow('layer-tl')).toBeTruthy();
    expect(elbow('layer-loose')).toBeNull();
    expect(
      document.querySelector('[data-layer-id="layer-1"]')?.classList.contains('is-group-mid'),
    ).toBe(true);
    expect(
      document.querySelector('[data-layer-id="layer-tl"]')?.classList.contains('is-group-mid'),
    ).toBe(false);
    expect(
      document.querySelector('[data-testid="desktop-readonly-timeline"] .tree-elbow'),
    ).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '收起 转写 的从属层' }));
    await waitFor(() => {
      expect(document.querySelector('[data-layer-id="layer-tl"]')).toBeNull();
    });
    expect(
      document.querySelector('[data-layer-id="layer-1"]')?.classList.contains('is-group-mid'),
    ).toBe(false);
    expect(screen.queryByText('gloss-a')).toBeNull();
    expect(screen.getByText('+1 层')).toBeTruthy();
    expect(document.querySelector('[data-layer-id="layer-loose"]')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '展开 转写 的从属层' }));
    expect(screen.getByText('gloss-a')).toBeTruthy();
    expect(elbow('layer-tl')).toBeTruthy();
    expect(screen.queryByText('+1 层')).toBeNull();
  });

  it('updates a text-only editor without rendering the workspace on each key', async () => {
    const model = readState.base();
    readState.model = {
      ...model,
      audioUrl: null,
      layers: model.layers.map((layer) => ({ ...layer, units: model.units })),
    };
    renderWorkspace();
    fireEvent.click(screen.getByText('alpha'));
    fireEvent.click(screen.getByText('alpha'));
    const editor = await waitFor(() => {
      const element = document.querySelector('.timeline-annotation-input');
      if (!(element instanceof HTMLTextAreaElement)) throw new Error('missing text editor');
      return element;
    });
    fireEvent.change(editor, { target: { value: 'alpha一' } });
    const renders = sidePaneContents.length;
    for (const value of ['alpha一二', 'alpha一二三']) {
      fireEvent.change(editor, { target: { value } });
      expect(editor.value).toBe(value);
      expect(editor.isConnected).toBe(true);
    }
    expect(sidePaneContents).toHaveLength(renders);
  });

  it('keeps the side pane content identical while typing a body', async () => {
    renderWorkspace();
    fireEvent.click(screen.getByText('alpha'));
    fireEvent.click(screen.getByText('alpha'));
    const input = await waitFor(bodyInput);
    const before = sidePaneContents[sidePaneContents.length - 1];
    fireEvent.change(input, { target: { value: 'alphax' } });
    fireEvent.change(input, { target: { value: 'alphaxy' } });
    expect(sidePaneContents[sidePaneContents.length - 1]).toBe(before);
  });
});

describe('DesktopTranscriptionWorkspacePage edge gaps (#562)', () => {
  function recordCalls(answer: (method: string, args: unknown) => unknown = () => null) {
    const calls: { method: string; args: unknown }[] = [];
    renderWorkspace('/transcription', async (_sessionId, method, args) => {
      calls.push({ method, args });
      return answer(method, args);
    });
    return calls;
  }

  it('clears only the end draft when input returns to the official time', async () => {
    const calls = recordCalls((method) => (method === 'units.readTimeDraft' ? [] : null));
    fireEvent.click(screen.getByText('alpha'));
    const end = screen.getByRole('textbox', { name: '结束时间' });
    fireEvent.change(end, { target: { value: '00:00:01.' } });
    fireEvent.blur(end);
    await waitFor(() => expect(calls.some((c) => c.method === 'units.putTimeDraft')).toBe(true));
    fireEvent.change(end, { target: { value: '00:00:01.000' } });
    fireEvent.blur(end);
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: 'units.discardTimeDraft',
        args: expect.objectContaining({ unitId: 'u-a', edge: 'end' }),
      }),
    );
    expect(calls.some((c) => c.method === 'units.moveEdge')).toBe(false);
  });

  it('cycles the current edge with E and nudges the shared boundary', async () => {
    const calls = recordCalls((method) => (method === 'units.readTimeDraft' ? [] : null));
    fireEvent.click(screen.getByText('alpha'));
    fireEvent.keyDown(window, { key: 'e' });
    expect(screen.getByTestId('desktop-edge-focus').textContent).toBe('当前边界：起点');
    fireEvent.keyDown(window, { key: 'e' });
    expect(screen.getByTestId('desktop-edge-focus').textContent).toBe('当前边界：终点');
    fireEvent.keyDown(window, { key: 'e' });
    expect(screen.getByTestId('desktop-edge-focus').textContent).toBe('当前边界：与下一段共用');
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => {
      expect(calls).toContainEqual({
        method: 'units.moveSharedBoundary',
        args: expect.objectContaining({ leftId: 'u-a', rightId: 'u-b', time: 1010 }),
      });
    });
    fireEvent.keyDown(window, { key: 'e' });
    expect(screen.getByTestId('desktop-edge-focus').textContent).toBe('当前边界：起点');
  });

  it('shows a draft typed against an older time side by side and rechecks it on request', async () => {
    const calls = recordCalls((method) =>
      method === 'units.readTimeDraft'
        ? [
            {
              unitId: 'u-a',
              edge: 'end',
              rawInput: '00:00:01.500',
              baseMs: 900,
              issue: null,
              updatedAt: '2026-01-01T00:00:00.000Z',
              currentMs: 1000,
              conflict: true,
            },
          ]
        : null,
    );
    fireEvent.click(screen.getByText('alpha'));
    expect(await screen.findByText('现正式时间 00:00:01.000')).toBeTruthy();
    expect(screen.getByText('你的输入 00:00:01.500')).toBeTruthy();
    expect(calls.some((call) => call.method === 'units.moveEdge')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '按新时间重新校验并提交' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        method: 'units.moveEdge',
        args: expect.objectContaining({ unitId: 'u-a', edge: 'end', time: 1500 }),
      });
    });
    await waitFor(() => expect(screen.queryByText('现正式时间 00:00:01.000')).toBeNull());
  });

  it('keeps an unfinished conflicting draft on the new base, or discards it', async () => {
    const calls = recordCalls((method) =>
      method === 'units.readTimeDraft'
        ? [
            {
              unitId: 'u-a',
              edge: 'start',
              rawInput: '00:00:00.',
              baseMs: 200,
              issue: 'format',
              updatedAt: '2026-01-01T00:00:00.000Z',
              currentMs: 0,
              conflict: true,
            },
          ]
        : null,
    );
    fireEvent.click(screen.getByText('alpha'));
    fireEvent.click(await screen.findByRole('button', { name: '按新时间重新校验并提交' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        method: 'units.putTimeDraft',
        args: {
          unitId: 'u-a',
          edge: 'start',
          rawInput: '00:00:00.',
          baseMs: 0,
          issue: 'format',
          viewScope: { kind: 'all', manuscriptId: 'ms-1' },
        },
      });
    });
    expect(calls.some((call) => call.method === 'units.moveEdge')).toBe(false);

    cleanup();
    const again = recordCalls((method) =>
      method === 'units.readTimeDraft'
        ? [
            {
              unitId: 'u-a',
              edge: 'start',
              rawInput: '00:00:00.300',
              baseMs: 200,
              issue: null,
              updatedAt: '2026-01-01T00:00:00.000Z',
              currentMs: 0,
              conflict: true,
            },
          ]
        : null,
    );
    fireEvent.click(screen.getByText('alpha'));
    fireEvent.click(await screen.findByRole('button', { name: '放弃草稿' }));
    await waitFor(() => {
      expect(again).toContainEqual({
        method: 'units.discardTimeDraft',
        args: { unitId: 'u-a', edge: 'start', viewScope: { kind: 'all', manuscriptId: 'ms-1' } },
      });
    });
    await waitFor(() => expect(screen.queryByRole('button', { name: '放弃草稿' })).toBeNull());
    expect(again.some((call) => call.method === 'units.moveEdge')).toBe(false);
  });

  it('confirms deletion in a modal that lists only non-empty children and returns focus on Escape', async () => {
    const calls = recordCalls((method) => {
      if (method === 'units.readTimeDraft') return [];
      if (method === 'units.deletePreview') {
        return {
          linkedTexts: 0,
          tokens: 2,
          morphemes: 0,
          notes: 1,
          lexemeLinks: 0,
          analysisCandidates: 0,
          customFieldValues: 0,
          drafts: 0,
          receptionRecords: 0,
        };
      }
      return null;
    });
    fireEvent.click(screen.getByText('alpha'));
    fireEvent.keyDown(window, { key: 'Delete' });
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('将删除这一段及下列下级内容');
    expect(dialog.textContent).toContain('词注 2');
    expect(dialog.textContent).toContain('备注 1');
    expect(dialog.textContent).not.toContain('语素');
    await waitFor(() => {
      fireEvent.keyDown(document.activeElement ?? document, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => expect(document.activeElement).toBe(annotation('alpha')));
    expect(calls.some((call) => call.method === 'units.delete')).toBe(false);
  });

  it('does not claim there are child contents when the delete preview has none', async () => {
    recordCalls((method) =>
      method === 'units.deletePreview'
        ? {
            linkedTexts: 0,
            tokens: 0,
            morphemes: 0,
            notes: 0,
            lexemeLinks: 0,
            analysisCandidates: 0,
            customFieldValues: 0,
            drafts: 0,
            receptionRecords: 0,
          }
        : null,
    );
    fireEvent.click(screen.getByText('alpha'));
    fireEvent.keyDown(window, { key: 'Delete' });
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('将删除这一段，撤销后仍用原来的身份');
    expect(dialog.textContent).not.toContain('下级内容');
  });

  it('keeps a stale undo step and drops it only when asked', async () => {
    const stale = {
      scopeId: 'manuscript/ms-1',
      epoch: 3,
      frameId: 'original',
      direction: 'undo',
      revisions: { 'manuscript/ms-1': 7 },
    };
    let dropped = false;
    const calls = recordCalls((method, args) => {
      if (method === 'history.state')
        return {
          scopeId: stale.scopeId,
          undo: dropped ? [] : [{ frameId: stale.frameId, scopeIds: [stale.scopeId] }],
          redo: [],
        };
      if (method === 'units.undo' && (args as { reportStale: boolean }).reportStale)
        return { stale };
      if (method === 'history.drop') {
        dropped = true;
        return true;
      }
      return null;
    });
    const undo = screen.getByRole('button', { name: /^撤销 ·/ });
    await waitFor(() => expect(undo).toBeEnabled());
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    const notice = await screen.findByTestId('desktop-edge-stale');
    expect(notice.textContent).toContain('该句段之后又被改过，先处理后续修改');
    expect(calls.some((call) => call.method === 'history.drop')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '放弃这一步撤销' }));
    await waitFor(() => {
      expect(calls).toContainEqual({ method: 'history.drop', args: stale });
    });
    await waitFor(() => expect(screen.queryByTestId('desktop-edge-stale')).toBeNull());
    await waitFor(() => expect(undo).toBeDisabled());
  });
});

describe('DesktopTranscriptionWorkspacePage layers (#597)', () => {
  it('lists both layers and creates a translation layer on the transcription host', async () => {
    const calls: { method: string; args: unknown }[] = [];
    readState.model = {
      ...readState.base(),
      layerId: 'layer-1',
      layers: [
        {
          id: 'layer-1',
          key: 'tx',
          name: { zh: '转写' },
          contentType: 'transcription',
          tierType: 'time-aligned',
          units: [],
        },
        {
          id: 'layer-tl',
          key: 'tl',
          name: { zh: '翻译' },
          contentType: 'translation',
          tierType: 'symbolic-association',
          units: [{ id: 'u-a', startMs: 0, endMs: 1000, text: 'gloss-a' }],
        },
      ],
    };
    renderWorkspace('/transcription', async (_sessionId, method, args) => {
      calls.push({ method, args });
      return { id: 'new-layer' };
    });
    expect(screen.getAllByRole('button', { name: '调整层高' }).length).toBeGreaterThan(0);
    const pane = sidePaneContents.at(-1);
    if (pane === undefined) throw new Error('missing context column');
    render(pane as ReactElement, { wrapper: MemoryRouter });
    fireEvent.click(screen.getByRole('button', { name: /^层\d+$/ }));
    expect(screen.getByRole('button', { name: /^译文翻译$/ })).toBeTruthy();
    fireEvent.contextMenu(
      within(screen.getByTestId('desktop-readonly-timeline')).getByText('转写'),
    );
    fireEvent.click(screen.getByRole('button', { name: /^新建层$/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /^新建翻译层/ }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        method: 'layers.create',
        args: expect.objectContaining({
          contentType: 'translation',
          tierType: 'symbolic-association',
          hosts: [{ hostLayerId: 'layer-1', preferred: true }],
        }),
      });
    });
  });

  it('hosts a new translation layer on the current transcription layer', async () => {
    const calls: { method: string; args: unknown }[] = [];
    readState.model = {
      ...readState.base(),
      layerId: 'layer-tl',
      links: [{ layerId: 'layer-tl', hostLayerId: 'layer-2', isPreferred: true, sortOrder: 0 }],
      layers: [
        {
          id: 'layer-1',
          key: 'tx',
          name: { zh: '转写' },
          contentType: 'transcription',
          tierType: 'time-aligned',
          units: [],
        },
        {
          id: 'layer-2',
          key: 'tx-2',
          name: { zh: '转写二' },
          contentType: 'transcription',
          tierType: 'time-aligned',
          units: [],
        },
        {
          id: 'layer-tl',
          key: 'tl',
          name: { zh: '翻译' },
          contentType: 'translation',
          tierType: 'symbolic-association',
          units: [],
        },
      ],
    };
    renderWorkspace('/transcription', async (_sessionId, method, args) => {
      calls.push({ method, args });
      return { id: 'new-layer' };
    });
    const pane = sidePaneContents.at(-1);
    if (pane === undefined) throw new Error('missing context column');
    render(pane as ReactElement, { wrapper: MemoryRouter });
    fireEvent.contextMenu(
      within(screen.getByTestId('desktop-readonly-timeline')).getByText('翻译'),
    );
    fireEvent.click(screen.getByRole('button', { name: /^新建层$/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /^新建翻译层/ }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        method: 'layers.create',
        args: expect.objectContaining({
          hosts: [{ hostLayerId: 'layer-2', preferred: true }],
        }),
      });
    });
  });

  it('skips a deleted layer key when creating the next translation layer', async () => {
    const calls: { method: string; args: unknown }[] = [];
    readState.model = {
      ...readState.base(),
      layerId: 'layer-1',
      layers: [
        {
          id: 'layer-1',
          key: 'tx',
          name: { zh: '转写' },
          contentType: 'transcription',
          tierType: 'time-aligned',
          units: [],
        },
      ],
    };
    renderWorkspace('/transcription', async (_sessionId, method, args) => {
      calls.push({ method, args });
      if (method === 'layers.listDeleted') {
        return [{ manuscriptId: 'ms-1', key: 'tl-2' }];
      }
      return { id: 'new-layer' };
    });
    const pane = sidePaneContents.at(-1);
    if (pane === undefined) throw new Error('missing context column');
    render(pane as ReactElement, { wrapper: MemoryRouter });
    fireEvent.contextMenu(
      within(screen.getByTestId('desktop-readonly-timeline')).getByText('转写'),
    );
    fireEvent.click(screen.getByRole('button', { name: /^新建层$/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /^新建翻译层/ }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        method: 'layers.create',
        args: expect.objectContaining({ key: 'tl-3' }),
      });
    });
  });
});

it('keeps one host queue when the generated spelling becomes the main layer', async () => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  const host = readState.base().layers[0]!;
  const units = readState.base().units.map((unit) => ({ ...unit, startMs: null, endMs: null }));
  const spelling = units.map((unit) => ({ ...unit, text: 'converted ' + unit.text }));
  Object.assign(readState.model, { layers: [{ ...host, units }], units });
  renderWorkspace();
  const first = screen.getByText('alpha').closest('li');
  readState.model = Object.assign(readState.base(), {
    layerId: 'generated',
    layers: [
      { ...host, units },
      {
        ...host,
        id: 'generated',
        name: { zh: '新写法' },
        tierType: 'symbolic-association',
        units: spelling,
      },
    ],
    links: [{ layerId: 'generated', hostLayerId: host.id, isPreferred: true, sortOrder: 0 }],
    units: spelling,
  });
  // Selection re-renders the workspace with the post-conversion read model.
  fireEvent.click(within(first!).getByText('alpha'));
  const rows = Array.from(
    document.querySelectorAll<HTMLElement>('.desktop-tx-alignment-list__rows > li'),
  );
  expect(rows.map((row) => row.dataset.unitId)).toEqual(['u-a', 'u-b']);
  expect(document.querySelectorAll('#desktop-alignment-editor-u-a')).toHaveLength(1);
  expect(annotation('converted alpha')).toBeNull();
  expect(rows[0]).toBe(first);
  fireEvent.click(within(rows[0]!).getByText('alpha'));
  fireEvent.click(await within(rows[0]!).findByText('converted alpha'));
  const editor = await within(rows[0]!).findByRole('textbox');
  expect(editor.dataset.layerId).toBe('generated');
  expect((editor as HTMLTextAreaElement).value).toBe('converted alpha');
});

it('mounts distant pending targets before moving focus and keeps the composing node', async () => {
  const height = vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(280);
  const rowHeight = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(52);
  HTMLElement.prototype.scrollIntoView = vi.fn();
  try {
    const base = readState.base();
    const pending = Array.from({ length: 300 }, (_, i) => ({
      ...base.units[0],
      id: 'pending-' + i,
      text: 'sentence ' + i,
      startMs: null,
      endMs: null,
    }));
    const units = [base.units[0], ...pending];
    Object.assign(readState.model, { units, layers: [{ ...base.layers[0], units }] });
    renderWorkspace();
    const list = document.querySelector<HTMLElement>('.desktop-tx-alignment-list ol')!;
    const first = within(list).getByText('sentence 0');
    expect(within(list).queryByText('sentence 299')).toBeNull();
    fireEvent.click(first);
    first.focus();
    fireEvent.keyDown(first, { key: 'End', shiftKey: true });
    const last = await within(list).findByText('sentence 299');
    expect(first.getAttribute('aria-pressed')).toBe('true');
    expect(last.getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(last);
    const row = last.closest('li')!;
    expect(row.getAttribute('aria-posinset')).toBe('300');
    expect(row.getAttribute('aria-setsize')).toBe('300');
    expect(row.querySelector('.desktop-tx-alignment-index')?.textContent).toBe('301');
    expect(list.children.length).toBeLessThan(40);
    // A measured neighbour pushes the focused endpoint below the outer viewport.
    const tiers = list.closest('.desktop-tx-tiers')!;
    list.getBoundingClientRect = () => new DOMRect(0, 0, 800, 280);
    tiers.getBoundingClientRect = () => new DOMRect(0, 0, 800, 144);
    let y = 200;
    last.getBoundingClientRect = () => new DOMRect(0, y, 100, 32);
    last.scrollIntoView = () => {
      y = 112;
    };
    await waitFor(() => expect(last.getBoundingClientRect().bottom).toBe(144));
    fireEvent.keyDown(last, { key: 'Escape' });
    expect(first.getAttribute('aria-pressed')).toBe('false');
    fireEvent.keyDown(last, { key: 'F2' });
    const editor = await within(row).findByRole('textbox');
    fireEvent.compositionStart(editor);
    fireEvent.scroll(list, { target: { scrollTop: 6000 } });
    fireEvent.keyDown(editor, { key: 'Escape', isComposing: true });
    expect(document.activeElement).toBe(editor);
    expect(within(row).getByRole('textbox')).toBe(editor);
    fireEvent.compositionEnd(editor);
    fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(document.activeElement).toBe(within(row).getByText('sentence 299')));
  } finally {
    height.mockRestore();
    rowHeight.mockRestore();
  }
});

it('selects and mounts an offscreen timed card before focus, edit and return', async () => {
  const window = vi.spyOn(windowing, 'timeWindow').mockReturnValue({ start: 0, end: 3 });
  try {
    const base = readState.base();
    const units = Array.from({ length: 120 }, (_, i) => ({
      ...base.units[0]!,
      id: 'time-' + i,
      text: 'timed ' + i,
      startMs: i * 1000,
      endMs: i * 1000 + 950,
    }));
    Object.assign(readState.model, { units, layers: [{ ...base.layers[0], units }] });
    renderWorkspace();
    const first = annotation('timed 0') as HTMLElement;
    expect(first).toBeTruthy();
    expect(annotation('timed 119')).toBeNull();
    first.focus();
    fireEvent.keyDown(first, { key: 'End' });
    await waitFor(() => expect(document.activeElement).toBe(annotation('timed 119')));
    const last = annotation('timed 119')!;
    fireEvent.keyDown(last, { key: 'F2' });
    await waitFor(() => expect(bodyInput().value).toBe('timed 119'));
    fireEvent.keyDown(bodyInput(), { key: 'Escape' });
    await waitFor(() => expect(document.activeElement).toBe(annotation('timed 119')));
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    await waitFor(() => expect(document.activeElement).toBe(first));
    expect(annotation('timed 119')).toBeNull();
  } finally {
    window.mockRestore();
  }
});
