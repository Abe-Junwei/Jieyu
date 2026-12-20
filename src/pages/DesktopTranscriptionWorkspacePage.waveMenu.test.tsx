/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocaleProvider } from '../i18n';
import { DesktopPageRouter, resetDesktopPageRouters } from '../test/desktopPageRouter';

const mediaInput = vi.hoisted(() => ({
  onRegionDblClick: undefined as ((unitId: string) => void) | undefined,
  onRegionContextMenu: undefined as ((regionId: string, x: number, y: number) => void) | undefined,
}));

const saveText = vi.hoisted(() => vi.fn(async () => true));

const playback = vi.hoisted(() => ({
  zoomToUnit: vi.fn(),
  seekTo: vi.fn(),
  togglePlayback: vi.fn(),
  setState: undefined as ((state: 'ready' | 'loading' | 'failed') => void) | undefined,
  isPlaying: false,
  waveformRef: { current: null as HTMLDivElement | null },
  spectrogramRef: { current: null as HTMLDivElement | null },
  instanceRef: { current: null },
}));

vi.mock('./useDesktopProjectReadController', () => ({
  useDesktopProjectReadController: () => ({
    sessionId: 'session-1',
    model: {
      manuscriptId: 'ms-1',
      links: [],
      manuscripts: [{ id: 'ms-1', title: { und: 'Story' }, timeMapping: null }],
      layers: [
        {
          id: 'layer-1',
          name: { zh: '转写' },
          contentType: 'transcription',
          tierType: 'time-aligned',
          units: [],
        },
      ],
      layerId: 'layer-1',
      units: [
        { id: 'u-a', startMs: 0, endMs: 1000, text: 'alpha', speakerId: null },
        { id: 'u-b', startMs: 1000, endMs: 2000, text: 'beta', speakerId: null },
      ],
      audioUrl: 'blob:test-audio',
    },
    notes: [],
    projectTitle: 'Project',
    error: '',
    openFolder: vi.fn(),
    selectManuscript: vi.fn(),
    saveText,
    persistTextDraft: vi.fn(async () => undefined),
    discardTextDraft: vi.fn(async () => undefined),
    inspectTextSave: vi.fn(async () => 'saved'),
    readTextDraft: vi.fn(async () => null),
    undoText: vi.fn(),
    refresh: vi.fn(async () => undefined),
    importRecording: vi.fn(),
  }),
}));

vi.mock('../contexts/AppSidePaneContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../contexts/AppSidePaneContext')>()),
  useRegisterAppSidePane: () => undefined,
}));

vi.mock('./useDesktopTranscriptionMediaController', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./useDesktopTranscriptionMediaController')>();
  const { useState } = await import('react');
  return {
    ...actual,
    useDesktopTranscriptionMediaController: (input: {
      onRegionDblClick?: (unitId: string) => void;
      onRegionContextMenu?: (regionId: string, x: number, y: number) => void;
    }) => {
      const [state, setState] = useState<'ready' | 'failed' | 'loading'>('ready');
      playback.setState = setState;
      mediaInput.onRegionContextMenu = input.onRegionContextMenu;
      mediaInput.onRegionDblClick = input.onRegionDblClick;
      return {
        waveformRef: playback.waveformRef,
        spectrogramRef: playback.spectrogramRef,
        instanceRef: playback.instanceRef,
        isReady: state === 'ready',
        hasAudio: true,
        loadError: state === 'failed' ? 'failed' : null,
        isPlaying: playback.isPlaying,
        duration: state === 'ready' ? 8 : 0,
        waveWidth: 800,
        zoomPercent: 100,
        fitPxPerSec: 100,
        maxZoomPercent: 200,
        zoomPxPerSec: state === 'ready' ? 100 : 0,
        scrollLeftPx: 0,
        rulerView: { start: 0, end: 8 },
        zoomToPercent: vi.fn(),
        zoomToUnit: playback.zoomToUnit,
        playbackRate: 1,
        volume: 1,
        loop: false,
        waveformDisplayMode: 'waveform' as const,
        waveformVisualStyle: 'balanced' as const,
        acousticOverlayMode: 'none' as const,
        setPlaybackRate: vi.fn(),
        setVolume: vi.fn(),
        setLoop: vi.fn(),
        setWaveformDisplayMode: vi.fn(),
        setWaveformVisualStyle: vi.fn(),
        setAcousticOverlayMode: vi.fn(),
        togglePlayback: playback.togglePlayback,
        playSegment: vi.fn(),
        seekBySeconds: vi.fn(),
        seekTo: playback.seekTo,
        timeAtClientX: (x: number) =>
          (x - (playback.waveformRef.current?.getBoundingClientRect().left ?? 0)) / 100,
      };
    },
  };
});

import { DesktopTranscriptionWorkspacePage } from './DesktopTranscriptionWorkspacePage';

afterEach(() => {
  resetDesktopPageRouters();
  cleanup();
  playback.setState = undefined;
  playback.isPlaying = false;
  saveText.mockReset().mockResolvedValue(true);
  playback.zoomToUnit.mockClear();
  playback.seekTo.mockClear();
  playback.togglePlayback.mockClear();
  delete (globalThis as { jieyuDesktop?: unknown }).jieyuDesktop;
});

const desktopCall = vi.hoisted(() =>
  vi.fn(async (_session: string, _method: string, _input?: unknown): Promise<unknown> => null),
);

function renderWorkspace() {
  desktopCall.mockClear();
  (globalThis as { jieyuDesktop?: unknown }).jieyuDesktop = {
    projectReadEnabled: true,
    chooseDesktopFolder: vi.fn(async () => ({ cancelled: true as const })),
    desktopCall: (session: string, method: string, input: unknown) =>
      method === 'notes.list' ? Promise.resolve([]) : desktopCall(session, method, input),
    desktopMediaUrl: vi.fn(async () => ({ url: '' })),
  };
  return render(
    <LocaleProvider locale="zh-CN">
      <DesktopPageRouter initialEntries={['/transcription']}>
        <Routes>
          <Route path="/" element={<div>home</div>} />
          <Route path="/transcription" element={<DesktopTranscriptionWorkspacePage />} />
        </Routes>
      </DesktopPageRouter>
    </LocaleProvider>,
  );
}

it('retains the stored range during load and failure, then re-enables browsing and gain dismissal', () => {
  const { container } = renderWorkspace();
  act(() => playback.setState!('loading'));
  const status = () => container.querySelector('.desktop-tx-wave-status')?.textContent;
  const ruler = () => container.querySelector('.desktop-tx-ruler .time-ruler-inner');
  expect(status()).toBe('波形：音频加载中');
  expect(ruler()?.hasAttribute('inert')).toBe(true);
  expect(ruler()?.querySelector('.time-ruler-tick-line-major')).toBeTruthy();
  expect(container.querySelectorAll('.desktop-tx-wave-control:disabled')).toHaveLength(2);
  act(() => playback.setState!('failed'));
  expect(status()).toBe('波形：音频加载失败');
  expect(ruler()?.hasAttribute('inert')).toBe(true);
  expect(playback.seekTo).not.toHaveBeenCalled();
  act(() => playback.setState!('ready'));
  expect(status()).toBeUndefined();
  expect(ruler()?.hasAttribute('inert')).toBe(false);
  const gain = screen.getByTestId('desktop-wave-gain') as HTMLDetailsElement;
  gain.open = true;
  fireEvent.pointerDown(screen.getByTestId('desktop-waveform'));
  expect(gain.open).toBe(false);
});

function openWaveMenu() {
  renderWorkspace();
  fireEvent.contextMenu(screen.getByTestId('desktop-waveform'), { clientX: 250, clientY: 40 });
  return screen.getByTestId('desktop-wave-menu');
}

describe('DesktopTranscriptionWorkspacePage waveform menu (#602)', () => {
  it('plays from the clicked time', () => {
    openWaveMenu();
    expect(screen.queryByRole('menuitem', { name: '标记为跳过处理' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: '删除句段' })).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: '从这里播放' }));
    expect(playback.seekTo).toHaveBeenCalledWith(2.5);
    expect(playback.togglePlayback).toHaveBeenCalledOnce();
    expect(screen.queryByTestId('desktop-wave-menu')).toBeNull();
  });

  it('keeps a failed body draft and blocks waveform double-click fitting', async () => {
    saveText.mockResolvedValue(false);
    renderWorkspace();
    fireEvent.click(screen.getByText('alpha'));
    fireEvent.click(screen.getByText('alpha'));
    const input = await screen.findByDisplayValue('alpha');
    fireEvent.change(input, { target: { value: 'unsaved alpha' } });
    act(() => mediaInput.onRegionDblClick?.('u-b'));
    await waitFor(() => expect(saveText).toHaveBeenCalled());
    expect(playback.zoomToUnit).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('unsaved alpha')).toBeTruthy();
  });

  it('fits the double-clicked waveform unit without starting playback', () => {
    renderWorkspace();
    act(() => mediaInput.onRegionDblClick?.('u-b'));
    expect(playback.zoomToUnit).toHaveBeenCalledWith(1, 2);
    expect(playback.togglePlayback).not.toHaveBeenCalled();
  });

  it('merges the waveform target even when another segment is selected', async () => {
    desktopCall.mockImplementation(async (_session: string, method: string) =>
      method === 'units.mergePreview'
        ? {
            keepId: 'u-a',
            removeId: 'u-b',
            gapMs: 0,
            noteCount: 0,
            separator: ' ',
            baseline: 'hash',
            earlier: [],
            later: [],
          }
        : null,
    );
    renderWorkspace();
    fireEvent.click(screen.getByText('beta'));
    act(() => {
      mediaInput.onRegionContextMenu?.('u-a', 50, 40);
    });
    fireEvent.click(screen.getByRole('menuitem', { name: /向后合并/ }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('合并下一段');
    expect(screen.queryByTestId('desktop-wave-menu')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '合并' }));
    await waitFor(() =>
      expect(desktopCall).toHaveBeenCalledWith(
        'session-1',
        'units.merge',
        expect.objectContaining({ keepId: 'u-a', removeId: 'u-b', separator: ' ' }),
      ),
    );
  });

  it('disables merge on the last waveform segment and hides it on empty space', () => {
    renderWorkspace();
    act(() => {
      mediaInput.onRegionContextMenu?.('u-b', 120, 40);
    });
    expect(screen.getByRole('menuitem', { name: /向后合并/ }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    fireEvent.contextMenu(screen.getByTestId('desktop-waveform'), { clientX: 250, clientY: 40 });
    expect(screen.queryByRole('menuitem', { name: /向后合并/ })).toBeNull();
  });

  it('asks to delete the segment under the waveform menu', async () => {
    const preview = {
      linkedTexts: 0,
      tokens: 0,
      morphemes: 0,
      notes: 0,
      lexemeLinks: 0,
      analysisCandidates: 0,
      customFieldValues: 0,
      drafts: 0,
      receptionRecords: 0,
    };
    desktopCall.mockImplementation(async (_session: string, method: string) =>
      method === 'units.deletePreview' ? preview : null,
    );
    renderWorkspace();
    act(() => {
      mediaInput.onRegionContextMenu?.('u-b', 120, 40);
    });
    fireEvent.click(screen.getByRole('menuitem', { name: '删除句段' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('将删除这一段');
    expect(desktopCall).toHaveBeenCalledWith('session-1', 'units.deletePreview', { unitId: 'u-b' });
    fireEvent.click(screen.getByRole('button', { name: '删除句段' }));
    await waitFor(() =>
      expect(desktopCall).toHaveBeenCalledWith(
        'session-1',
        'units.delete',
        expect.objectContaining({
          unitId: 'u-b',
          viewScope: { kind: 'all', manuscriptId: 'ms-1' },
        }),
      ),
    );
  });

  it('offers skip processing from a waveform segment context menu', async () => {
    renderWorkspace();
    expect(mediaInput.onRegionContextMenu).toBeTypeOf('function');
    act(() => {
      mediaInput.onRegionContextMenu?.('u-b', 120, 40);
    });
    fireEvent.click(screen.getByRole('menuitem', { name: '标记为跳过处理' }));
    await waitFor(() =>
      expect(desktopCall).toHaveBeenCalledWith('session-1', 'units.setSkipProcessing', {
        operationId: expect.any(String),
        unitId: 'u-b',
        skip: true,
        viewScope: { kind: 'all', manuscriptId: 'ms-1' },
      }),
    );
  });

  it('offers skip processing on the highlighted waveform segment', async () => {
    renderWorkspace();
    fireEvent.click(screen.getByText('alpha'));
    fireEvent.contextMenu(screen.getByTestId('desktop-wave-body'), { clientX: 900, clientY: 40 });
    fireEvent.click(screen.getByRole('menuitem', { name: '标记为跳过处理' }));
    await waitFor(() =>
      expect(desktopCall).toHaveBeenCalledWith('session-1', 'units.setSkipProcessing', {
        operationId: expect.any(String),
        unitId: 'u-a',
        skip: true,
        viewScope: { kind: 'all', manuscriptId: 'ms-1' },
      }),
    );
  });

  it('marks the segment under the waveform click as skip processing', async () => {
    renderWorkspace();
    fireEvent.contextMenu(screen.getByTestId('desktop-waveform'), { clientX: 50, clientY: 40 });
    fireEvent.click(screen.getByRole('menuitem', { name: '标记为跳过处理' }));
    await waitFor(() =>
      expect(desktopCall).toHaveBeenCalledWith('session-1', 'units.setSkipProcessing', {
        operationId: expect.any(String),
        unitId: 'u-a',
        skip: true,
        viewScope: { kind: 'all', manuscriptId: 'ms-1' },
      }),
    );
  });

  it('clears the selection when the empty waveform is clicked', () => {
    renderWorkspace();
    fireEvent.click(screen.getByText('alpha'));
    expect(
      document
        .querySelector('.timeline-annotation[title="alpha"]')
        ?.classList.contains('timeline-annotation-selected'),
    ).toBe(true);
    fireEvent.pointerDown(screen.getByTestId('desktop-waveform'), {
      button: 0,
      clientX: 250,
      clientY: 40,
    });
    fireEvent.pointerUp(window);
    expect(
      document
        .querySelector('.timeline-annotation[title="alpha"]')
        ?.classList.contains('timeline-annotation-selected'),
    ).toBe(false);
    expect(screen.queryByRole('menuitem', { name: '清除选区' })).toBeNull();
  });
});
