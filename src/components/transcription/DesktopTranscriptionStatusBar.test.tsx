// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DesktopTranscriptionStatusBar } from './DesktopTranscriptionStatusBar';
afterEach(cleanup);

it('shows the current segment and only exposes retry for a failed or unknown write', () => {
  const retry = vi.fn();
  const props = { locale: 'en-US' as const, index: 2, total: 8, selectedCount: 1, onRetry: retry };
  const { rerender } = render(<DesktopTranscriptionStatusBar {...props} status="saved" />);
  expect(screen.getByText('Text saved')).toBeTruthy();
  expect(screen.getByText('Segment 2 / 8')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
  rerender(<DesktopTranscriptionStatusBar {...props} status="failed" />);
  fireEvent.click(screen.getByRole('button', { name: 'Retry save' }));
  expect(retry).toHaveBeenCalledOnce();
  rerender(<DesktopTranscriptionStatusBar {...props} status="conflict" />);
  expect(screen.queryByRole('button')).toBeNull();
});

it('clears transient hints, shows totals without a selection, and localizes Chinese', () => {
  const props = {
    locale: 'zh-CN' as const,
    index: 0,
    total: 8,
    selectedCount: 2,
    onRetry: () => {},
  };
  const { rerender } = render(<DesktopTranscriptionStatusBar {...props} status="pending" />);
  expect(screen.getByText('正文待保存')).toBeTruthy();
  expect(screen.getByText('共 8 段')).toBeTruthy();
  expect(screen.getByText('已选择 2 段')).toBeTruthy();
  rerender(
    <DesktopTranscriptionStatusBar {...props} selectedCount={0} status="saved" hint="moving" />,
  );
  expect(screen.getByText('moving')).toBeTruthy();
  rerender(<DesktopTranscriptionStatusBar {...props} selectedCount={0} status="saved" />);
  expect(screen.queryByText('moving')).toBeNull();
  expect(screen.queryByText('已选择 2 段')).toBeNull();
});

it.each([
  ['en-US', 0, '0 segments'],
  ['en-US', 1, '1 segment'],
  ['en-US', 2, '2 segments'],
  ['zh-CN', 1, '共 1 段'],
] as const)('formats the unselected total in %s for %i', (locale, total, label) => {
  render(
    <DesktopTranscriptionStatusBar
      locale={locale}
      index={0}
      total={total}
      selectedCount={0}
      status="saved"
      onRetry={() => {}}
    />,
  );
  expect(screen.getByText(label)).toBeTruthy();
});
