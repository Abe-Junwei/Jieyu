/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DesktopTranscriptionEdgeChrome } from './DesktopTranscriptionEdgeChrome';

import {
  DesktopTranscriptionStatusProvider,
  DesktopTranscriptionStatusBar,
} from '../components/transcription/DesktopTranscriptionStatusBar';
afterEach(cleanup);
function edgeProps() {
  const noop = vi.fn();
  const props = {
    locale: 'zh-CN' as const,
    place: null,
    start: '',
    end: '',
    saved: true,
    hasMedia: true,
    tip: null,
    edgeFocus: null,
    conflicts: { start: null, end: null },
    stale: null,
    menu: { x: 10, y: 10, canLink: false, skipped: false },
    deletePrompt: null,
    onRebase: noop,
    onDiscardDraft: noop,
    onDropStale: noop,
    onEdit: noop,
    onFlush: noop,
    onCloseMenu: noop,
    onLink: noop,
    onClearText: noop,
    onToggleSkip: noop,
    onAskDelete: noop,
    onAskSplit: noop,
    onCancelDelete: noop,
    onConfirmDelete: noop,
  };
  return { props, noop };
}

it.each([['one'], ['one', 'two']].map((unitIds) => ({ unitIds })))(
  'distinguishes shared deletion from clearing $unitIds',
  ({ unitIds }) => {
    const { props } = edgeProps();
    const counts = {
      sharedSpelling: true as const,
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
    const prompt = { unitIds, counts };
    const view = render(
      <DesktopTranscriptionEdgeChrome {...props} menu={null} deletePrompt={prompt} />,
    );
    const warning = '其他写法层中的对应语段也会一起删除。';
    expect(screen.getByRole('dialog').textContent).toContain(warning);
    view.rerender(
      <DesktopTranscriptionEdgeChrome
        {...props}
        menu={null}
        deletePrompt={{ ...prompt, textLayerId: 'b' }}
      />,
    );
    expect(screen.getByRole('dialog').textContent).not.toContain(warning);
  },
);

it('hides unavailable link, split and clear actions, then shows them when executable', () => {
  const { props, noop } = edgeProps();
  const view = render(<DesktopTranscriptionEdgeChrome {...props} splitDisabledReason="outside" />);
  expect(screen.queryByRole('menuitem', { name: '拆分句段' })).toBeNull();
  expect(screen.queryByText(/联动共用边界/)).toBeNull();
  view.rerender(
    <DesktopTranscriptionEdgeChrome {...props} menu={{ ...props.menu, canLink: true }} />,
  );
  expect(screen.getByRole('menuitem', { name: '拆分句段' })).toBeTruthy();
  expect(screen.getByText(/联动共用边界/)).toBeTruthy();
  view.rerender(
    <DesktopTranscriptionEdgeChrome
      {...props}
      menu={{ ...props.menu, layerName: '译文', canClearText: false }}
    />,
  );
  expect(screen.queryByText(/清空.*译文/)).toBeNull();
  view.rerender(
    <DesktopTranscriptionEdgeChrome
      {...props}
      menu={{ ...props.menu, layerName: '译文', canClearText: true }}
    />,
  );
  expect(screen.getByText(/清空.*译文/)).toBeTruthy();
  view.rerender(
    <DesktopTranscriptionStatusProvider>
      <DesktopTranscriptionEdgeChrome
        {...props}
        place={{ index: 1, total: 3 }}
        menu={null}
        start="00:00:01.000"
        end="00:00:02.000"
      />
      <DesktopTranscriptionStatusBar
        locale="zh-CN"
        status="saved"
        index={1}
        total={3}
        selectedCount={1}
        onRetry={noop}
      />
    </DesktopTranscriptionStatusProvider>,
  );
  const start = screen.getByRole('textbox', { name: '起点' });
  expect(start.closest('[data-testid="desktop-transcription-status"]')).toBeTruthy();
  expect(screen.getAllByTestId('desktop-transcription-status')).toHaveLength(1);
  fireEvent.change(start, { target: { value: '00:00:01.100' } });
  expect(noop).toHaveBeenCalledWith('start', '00:00:01.100');
  fireEvent.blur(start);
  expect(noop).toHaveBeenCalledWith('start');
  view.rerender(
    <DesktopTranscriptionStatusProvider>
      <DesktopTranscriptionEdgeChrome {...props} place={null} menu={null} footer="Text tools" />
      <DesktopTranscriptionStatusBar
        locale="zh-CN"
        status="saved"
        index={0}
        total={3}
        selectedCount={0}
        onRetry={noop}
      />
    </DesktopTranscriptionStatusProvider>,
  );
  expect(screen.queryByRole('textbox', { name: '起点' })).toBeNull();
  expect(
    screen.getByText('Text tools').closest('[data-testid="desktop-transcription-status"]'),
  ).toBeTruthy();
  expect(screen.getAllByTestId('desktop-transcription-status')).toHaveLength(1);
});
