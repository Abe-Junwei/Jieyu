/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DesktopTranscriptionEdgeChrome } from './DesktopTranscriptionEdgeChrome';

afterEach(cleanup);
it('hides unavailable link, split and clear actions, then shows them when executable', () => {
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
});
