/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DesktopTextLanguageDialog } from './DesktopTextLanguageDialog';
import { DesktopSegmentFormDialog } from './DesktopSegmentFormDialog';
import type { TextLanguageState } from '../app/desktopProjectReadPageAccess';
afterEach(cleanup);
const state: TextLanguageState = {
  basis: {
    baseBody: 'abcd',
    baseTextId: 'text',
    baseFormRevision: 1,
    baseLayerLanguageBasis: 'a'.repeat(64),
    baseRole: 'transcription',
    basisNeedsReview: false,
  },
  defaultId: 'a',
  ranges: [
    { id: 'r', start: 1, end: 3, state: 'confirmed', languageId: 'b', reason: null, evidence: [] },
  ],
};
it('shows existing readonly language details without offering a write', () => {
  render(
    <DesktopTextLanguageDialog
      locale="en-US"
      state={state}
      review={false}
      readOnly
      members={[
        { id: 'a', name: 'Default', orthography: '' },
        { id: 'b', name: 'Second', orthography: 'Field' },
      ]}
      busy={false}
      unknown={false}
      error={null}
      onClose={vi.fn()}
      onSubmit={vi.fn()}
    />,
  );
  expect(screen.getByRole('dialog', { name: 'Language marking details' })).toBeVisible();
  expect(screen.getByDisplayValue('abcd')).toHaveAttribute('readonly');
  expect(screen.getByText('bc · Second')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  expect(screen.queryByRole('combobox')).toBeNull();
});
it('keeps the counterpart when rechecking a form and allows a fresh native selection', () => {
  const submit = vi.fn();
  const props = {
    locale: 'en-US' as const,
    state: { textId: 'text', revision: 1, body: 'abcd', ranges: [] },
    intent: { selection: { body: 'abcd', start: 1, end: 4 }, side: 'actual' as const },
    returnFocus: undefined,
    busy: false,
    pending: false,
    error: true,
    onCancel: vi.fn(),
    onReload: vi.fn(),
    onSubmit: submit,
  };
  const { rerender } = render(<DesktopSegmentFormDialog {...props} />);
  fireEvent.change(screen.getByRole('textbox', { name: 'Target form' }), {
    target: { value: 'kept' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Reload and confirm selection' }));
  rerender(
    <DesktopSegmentFormDialog
      {...props}
      error={false}
      state={{ ...props.state, body: 'xy', revision: 2 }}
    />,
  );
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  const text = screen.getByDisplayValue('xy') as HTMLTextAreaElement;
  text.setSelectionRange(0, 2);
  fireEvent.select(text);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(submit).toHaveBeenCalledWith(
    expect.objectContaining({ revision: 2, start: 0, end: 2, counterpart: 'kept' }),
  );
});
