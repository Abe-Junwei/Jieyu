/** @vitest-environment jsdom */
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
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
it('shows existing readonly language details without offering a write or losing focus in StrictMode', async () => {
  const anchor = document.createElement('button');
  document.body.append(anchor);
  render(
    <StrictMode>
      <DesktopTextLanguageDialog
        locale="en-US"
        returnFocus={anchor}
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
      />
    </StrictMode>,
  );
  await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  expect(screen.getByRole('dialog', { name: 'Language marking details' })).toBeVisible();
  expect(screen.getByDisplayValue('abcd')).toHaveAttribute('readonly');
  expect(screen.getByDisplayValue('abcd')).toHaveFocus();
  expect(screen.getByText('bc · Second')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  expect(screen.queryByRole('combobox')).toBeNull();
  anchor.remove();
});
it('shows display names on readonly language details and keeps picker paths', () => {
  const members = [
    { id: 'a', name: 'Karang', shown: 'Village', orthography: '' },
    { id: 'b', name: 'Karang › South', shown: 'South bank', orthography: 'Field' },
  ];
  const { rerender } = render(
    <DesktopTextLanguageDialog
      locale="en-US"
      state={state}
      review={false}
      readOnly
      members={members}
      busy={false}
      unknown={false}
      error={null}
      onClose={vi.fn()}
      onSubmit={vi.fn()}
    />,
  );
  expect(screen.getByText('bc · South bank')).toBeVisible();
  expect(screen.queryByText('Karang › South')).toBeNull();
  rerender(
    <DesktopTextLanguageDialog
      locale="en-US"
      state={state}
      selection={{ body: 'abcd', start: 1, end: 3 }}
      review={false}
      readOnly={false}
      members={members}
      busy={false}
      unknown={false}
      error={null}
      onClose={vi.fn()}
      onSubmit={vi.fn()}
    />,
  );
  expect(screen.getByRole('option', { name: /Karang › South/ })).toBeVisible();
  expect(screen.queryByRole('option', { name: /South bank/ })).toBeNull();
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

it('keeps the existing form background under a clipped language preview without adding an editor', async () => {
  const { DesktopTextLanguagePreview } =
    await import('../components/desktop/DesktopTextLanguagePreview');
  const { container } = render(
    <DesktopTextLanguagePreview
      original="abcd"
      body="abcd"
      from={2}
      to={4}
      ranges={state.ranges}
      forms={[
        {
          id: 'form',
          start: 1,
          end: 4,
          side: 'actual',
          selected: 'bcd',
          counterpart: 'target',
          needsReview: false,
        },
      ]}
      names={{ b: { und: 'Second' } }}
      defaultId="a"
      locale="en-US"
      label="Right side"
    />,
  );
  expect(screen.getByLabelText('Right side')).toHaveTextContent('cd');
  expect(
    container.querySelector('mark[data-form-side="actual"] .timeline-segment-language-mark'),
  ).toHaveTextContent('c');
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
});

it('requires a fresh selection after rereading a newer text revision', () => {
  const submit = vi.fn();
  const props = {
    locale: 'en-US' as const,
    state,
    selection: { body: 'abcd', start: 1, end: 2 },
    review: false,
    readOnly: false,
    members: [
      { id: 'a', name: 'Default', orthography: '' },
      { id: 'b', name: 'Second', orthography: '' },
    ],
    busy: false,
    unknown: false,
    error: null,
    onClose: vi.fn(),
    onSubmit: submit,
  };
  const { rerender } = render(<DesktopTextLanguageDialog {...props} />);
  rerender(
    <DesktopTextLanguageDialog
      {...props}
      key="reread"
      review
      reselect
      state={{ ...state, basis: { ...state.basis, baseBody: 'xabcd', baseFormRevision: 2 } }}
    />,
  );
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  const editor = screen.getByRole('textbox') as HTMLTextAreaElement;
  editor.focus();
  editor.setSelectionRange(2, 3);
  fireEvent.select(editor);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(submit).toHaveBeenCalledWith(2, 3, 'a');
});

it('previews only the parts of existing marks inside the new selection', () => {
  const submit = vi.fn();
  render(
    <DesktopTextLanguageDialog
      locale="en-US"
      state={{
        ...state,
        ranges: [
          { ...state.ranges[0]!, start: 0, end: 2 },
          { ...state.ranges[0]!, id: 'right', start: 2, end: 4, languageId: 'a' },
        ],
      }}
      selection={{ body: 'abcd', start: 1, end: 3 }}
      review={false}
      readOnly={false}
      members={[
        { id: 'a', name: 'Default', orthography: '' },
        { id: 'b', name: 'Second', orthography: '' },
      ]}
      busy={false}
      unknown={false}
      error={null}
      onClose={vi.fn()}
      onSubmit={submit}
    />,
  );

  expect(screen.getByDisplayValue('bc')).toBeVisible();
  expect(screen.getByText('Existing markings in the selection')).toBeVisible();
  const rows = screen.getAllByRole('listitem');
  expect(rows.map((row) => row.textContent)).toEqual(['b · Second', 'c · Default']);
  const choice = screen.getByRole('combobox', { name: 'Set language' });
  expect(rows[1]!.compareDocumentPosition(choice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.change(choice, { target: { value: 'b' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(submit).toHaveBeenCalledWith(1, 3, 'b');
});
