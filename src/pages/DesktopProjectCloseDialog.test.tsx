// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LocaleProvider, preloadLocaleDictionary, type Locale } from '../i18n';
import type { ProjectCloseState } from '../desktop/projectClose';
import { DesktopProjectCloseDialog } from './DesktopProjectCloseDialog';

beforeAll(async () => {
  await Promise.all([preloadLocaleDictionary('en-US'), preloadLocaleDictionary('zh-CN')]);
});
afterEach(cleanup);

function show(phase: ProjectCloseState['phase'], locale: Locale = 'en-US') {
  const onAction = vi.fn();
  function view(step: ProjectCloseState['phase']) {
    return (
      <LocaleProvider locale={locale}>
        <DesktopProjectCloseDialog
          state={{ phase: step, title: 'River', draftAreas: ['Profile', 'Transcript'] }}
          onAction={onAction}
        />
      </LocaleProvider>
    );
  }
  const { rerender } = render(view(phase));
  return { onAction, change: (next: ProjectCloseState['phase']) => rerender(view(next)) };
}

it('shows the project identity, announces what ends and defaults to cancel', () => {
  const { onAction } = show('history');
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Close project? River');
  const cancel = screen.getByRole('button', { name: 'Cancel' });
  expect(cancel).toHaveFocus();
  expect(cancel).toHaveAccessibleDescription(/undo history/);
  fireEvent.keyDown(cancel, { key: 'Escape' });
  expect(onAction).toHaveBeenCalledWith('cancel');
  fireEvent.click(screen.getByRole('button', { name: 'Close project' }));
  expect(onAction).toHaveBeenLastCalledWith('close');
});

it('offers a single decision covering all drafts, blocks dismissal during save, and restricts retries', () => {
  const { onAction, change } = show('drafts');
  expect(screen.getByRole('status')).toHaveTextContent('Profile and Transcript');
  const cancel = screen.getByRole('button', { name: 'Cancel' });
  expect(cancel).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Save and close' }));
  change('saving');
  expect(screen.getByRole('dialog')).toHaveFocus();
  for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(onAction.mock.calls).toEqual([['save']]);
  change('saveFailed');
  expect(screen.getByRole('alert')).toHaveTextContent(/Profile and Transcript/);
  expect(screen.getByRole('button', { name: 'Cancel closing' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Retry save' }));
  change('saveUnknown');
  expect(screen.queryByText('Discard and close')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Check result' }));
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(onAction.mock.calls).toEqual([['save'], ['retrySave'], ['verifySave'], ['cancel']]);
});

it('only explicitly discards drafts and keeps the cancel action first in Chinese', () => {
  const { onAction } = show('drafts', 'zh-CN');
  expect(screen.getByRole('button', { name: '取消' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: '放弃并关闭' }));
  expect(onAction.mock.calls).toEqual([['discard']]);
});

it('locks dismissal during release, retry and verification and only refreshes the list afterwards', () => {
  const { onAction, change } = show('checking');
  expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled();
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  change('closing');
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  change('releaseFailed');
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: 'Retry release' }));
  change('closeUnknown');
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: 'Check status' }));
  change('refreshFailed');
  fireEvent.click(screen.getByRole('button', { name: 'Refresh list' }));
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(onAction.mock.calls).toEqual([['retryRelease'], ['verifyClose'], ['refresh'], ['home']]);
});

it.each([
  ['busy', 'Return to project', 'cancel'],
  ['changed', 'Dismiss', 'cancel'],
  ['recording', 'Back to recording', 'recording'],
  ['invalid', 'Edit details', 'edit'],
  ['conflict', 'Review edits', 'review'],
  ['closeFailed', 'Retry closing', 'retryClose'],
] as const)('offers the recovery action for %s', (phase, label, action) => {
  const { onAction } = show(phase);
  fireEvent.click(screen.getByRole('button', { name: label }));
  expect(onAction.mock.calls).toEqual([[action]]);
});
