// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QingEmptyContext } from '../components/QingEmpty';
import { DesktopNoAudioState } from './DesktopNoAudioState';
import { ToastProvider } from '../contexts/ToastContext';
import { featureFlags } from '../ai/config/featureFlags';
import {
  AppSidePaneProvider,
  useAppSidePaneRegistrationSnapshot,
} from '../contexts/AppSidePaneContext';
import { LocaleProvider } from '../i18n';
import { forgetOpenProjectSession } from '../desktop/openProjectSession';
import { DesktopPageRouter, resetDesktopPageRouters } from '../test/desktopPageRouter';
import { DesktopTranscriptionWorkspacePage } from './DesktopTranscriptionWorkspacePage';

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
    })),
  },
}));
vi.mock('wavesurfer.js/dist/plugins/regions.esm.js', () => ({
  default: { create: vi.fn(() => ({ on: vi.fn(), destroy: vi.fn(), clearRegions: vi.fn() })) },
}));

afterEach(() => {
  resetDesktopPageRouters();
  cleanup();
  forgetOpenProjectSession();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'fullscreenElement');
  Reflect.deleteProperty(document, 'exitFullscreen');
  delete (globalThis as { jieyuDesktop?: unknown }).jieyuDesktop;
});

function SidePaneProbe() {
  const registration = useAppSidePaneRegistrationSnapshot();
  return <div data-testid="side-pane-probe">{registration === null ? 'absent' : 'registered'}</div>;
}

describe('DesktopTranscriptionWorkspacePage', () => {
  it('opens the transcription workspace unless the flag is forced off', () => {
    expect(featureFlags.desktopTranscriptionWorkspaceEnabled).toBe(true);
  });

  it('uses the available actions to choose a Qing transcription illustration', () => {
    const start = (text: boolean, hide = false) => (
      <LocaleProvider locale="zh-CN">
        <QingEmptyContext.Provider value={true}>
          <DesktopNoAudioState
            onImport={vi.fn()}
            {...(text ? { onNewText: vi.fn() } : {})}
            hideIllustration={hide}
          />
        </QingEmptyContext.Provider>
      </LocaleProvider>
    );
    const view = render(start(true));
    expect(view.container.querySelector('[data-qing-empty="transcript"]')).toBeTruthy();
    view.rerender(start(false));
    expect(view.container.querySelector('[data-qing-empty="recording"]')).toBeTruthy();
    view.rerender(start(false, true));
    expect(view.container.querySelector('[data-qing-empty]')).toBeNull();
  });

  it('keeps the empty state when a legacy host exposes a sample opener', async () => {
    const exitFullscreen = vi.fn(async () => {});
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
    Object.defineProperty(document, 'exitFullscreen', {
      configurable: true,
      value: exitFullscreen,
    });
    const openBundledSample = vi.fn(async () => ({ sessionId: 'sample-session' }));
    (globalThis as { jieyuDesktop?: unknown }).jieyuDesktop = {
      projectReadEnabled: true,
      chooseDesktopFolder: vi.fn(async () => ({ cancelled: true as const })),
      openBundledSample,
      desktopCall: vi.fn(async () => {
        throw new Error('unused');
      }),
      desktopMediaUrl: vi.fn(async () => ({ url: '' })),
    };

    render(
      <AppSidePaneProvider>
        <LocaleProvider locale="zh-CN">
          <ToastProvider>
            <SidePaneProbe />
            <DesktopPageRouter initialEntries={['/transcription']}>
              <Routes>
                <Route path="/" element={<div>home</div>} />
                <Route path="/transcription" element={<DesktopTranscriptionWorkspacePage />} />
              </Routes>
            </DesktopPageRouter>
          </ToastProvider>
        </LocaleProvider>
      </AppSidePaneProvider>,
    );

    expect(screen.getByTestId('desktop-transcription-workspace')).toBeTruthy();
    expect(screen.queryByText('稿件与层')).toBeNull();
    expect(screen.queryByText('这个文件夹里还没有转写稿')).toBeNull();
    expect(screen.queryByRole('button', { name: '打开文件夹' })).toBeNull();
    expect(screen.queryByTestId('desktop-no-audio-bar')).toBeNull();
    expect(screen.queryByTestId('desktop-text-axis-status')).toBeNull();
    expect(screen.getByTestId('desktop-no-audio')).toBeTruthy();
    expect(screen.getByRole('heading', { name: '开始转写' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '新建转写稿' })).toBeTruthy();
    expect(screen.getByTestId('side-pane-probe').textContent).toBe('absent');
    expect(screen.getByRole('button', { name: '导入录音…' })).toBeTruthy();
    expect(screen.queryByText('转写')).toBeNull();
    expect(screen.queryByTestId('desktop-waveform')).toBeNull();
    expect(screen.queryByText('片段检查器')).toBeNull();
    await waitFor(() => expect(openBundledSample).not.toHaveBeenCalled());
    expect(exitFullscreen).not.toHaveBeenCalled();
  });

  it.each(['导入录音…', '新建转写稿'])(
    'requires a configured project before %s can write anything',
    async (entry) => {
      const importRecording = vi.fn(async () => ({ cancelled: true }));
      const desktopCall = vi.fn(async () => {
        throw new Error('no active session');
      });
      (globalThis as { jieyuDesktop?: unknown }).jieyuDesktop = {
        projectReadEnabled: true,
        chooseDesktopFolder: async () => ({ cancelled: true }),
        desktopMediaUrl: async () => ({ url: '' }),
        desktopCall,
        importRecording,
        searchCreationLanguages: async () => ({ entries: [], total: 0, next: null }),
      };
      render(
        <LocaleProvider locale="zh-CN">
          <ToastProvider>
            <DesktopPageRouter initialEntries={['/transcription']}>
              <Routes>
                <Route path="/transcription" element={<DesktopTranscriptionWorkspacePage />} />
              </Routes>
            </DesktopPageRouter>
          </ToastProvider>
        </LocaleProvider>,
      );
      fireEvent.click(screen.getByRole('button', { name: entry }));
      const dialog = await screen.findByRole('dialog', { name: '新建项目' });
      expect(dialog.querySelector('input[aria-invalid]')).toBeTruthy();
      expect(importRecording).not.toHaveBeenCalled();
      expect(desktopCall).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: '取消' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(importRecording).not.toHaveBeenCalled();
    },
  );

  it('does not import Dexie or ReadyWorkspace orchestrator modules', () => {
    const source = readFileSync(
      join(process.cwd(), 'src/pages/DesktopTranscriptionWorkspacePage.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/from ['"].*dexie/i);
    expect(source).not.toMatch(/readyWorkspace/i);
    const css = readFileSync(
      join(process.cwd(), 'src/styles/pages/desktop-transcription-workspace.css'),
      'utf8',
    );
    expect(css).toMatch(
      /\.desktop-tx-bar\s*\{[^}]*border-bottom:\s*1px solid var\(--divider-base\)/,
    );
    expect(css).not.toMatch(/\.desktop-tx-bar\s*\{[^}]*box-shadow/);
    expect(css).toMatch(
      /\.desktop-tx-lane \.timeline-annotation\.timeline-annotation-selected[\s\S]*var\(--surface-panel\)[\s\S]*var\(--desktop-tx-card-edge\)[\s\S]*var\(--radius-md\)[\s\S]*var\(--desktop-tx-card-lift\)/,
    );
    expect(css).not.toMatch(/\.desktop-tx-lane[^{]*timeline-annotation-selected[^{]*\{[^}]*rgb\(/);
    expect(css).toMatch(
      /\.desktop-tx-lane\s+\.timeline-annotation:focus-within:not\([\s\S]*?\)\s*\{[^}]*box-shadow:\s*none/,
    );
    expect(css).toMatch(
      /\.desktop-tx-lane \.timeline-annotation:focus-visible\s*\{[^}]*outline:\s*1\.5px solid var\(--focus-color\)/,
    );
    expect(css).toMatch(
      /\.desktop-tx-lane \.timeline-annotation:active:focus-visible\s*\{[^}]*outline:\s*none/,
    );
    expect(css).toMatch(
      /\.desktop-tx-lane \.timeline-annotation-resize-handle[\s\S]*display:\s*none/,
    );
    expect(css).toMatch(
      /timeline-annotation-selected\s+\.timeline-annotation-resize-handle[\s\S]*display:\s*block/,
    );
    expect(css).toMatch(
      /\.desktop-tx-lane > \.desktop-tx-layer-label::after\s*\{[^}]*background:\s*var\(--border-subtle\)/,
    );
    expect(css).toMatch(
      /\.desktop-tx-lane > \.desktop-tx-layer-label:hover\s*\{[^}]*color-mix\(in srgb, var\(--text-primary\) 6%, var\(--surface-panel\)\)/,
    );
    expect(css).not.toMatch(
      /\.desktop-tx-lane > \.desktop-tx-layer-label:hover\s*\{[^}]*(font-size|font-weight)/,
    );
    expect(css).toMatch(
      /\.desktop-tx-lane > \.desktop-tx-layer-label:active\s*\{[^}]*color-mix\(in srgb, var\(--text-primary\) 8%, var\(--surface-panel\)\)/,
    );
    expect(css).toMatch(
      /\.desktop-tx-lane > \.desktop-tx-layer-label:focus-visible\s*\{[^}]*outline:\s*1\.5px solid var\(--focus-color\)/,
    );
    expect(css).toMatch(
      /\.desktop-tx-workspace\.is-header-folded \.desktop-tx-stage::before,\s*\.desktop-tx-workspace\.is-no-audio \.desktop-tx-stage::before\s*\{[^}]*content:\s*none/,
    );
    expect(css).toMatch(
      /\.desktop-tx-lane\.is-group-mid > \.desktop-tx-layer-label::after\s*\{[^}]*content:\s*none/,
    );
    expect(css).toMatch(/\.desktop-tx-lane \.timeline-annotation\s*\{[^}]*top:\s*4px/);
  });
});
