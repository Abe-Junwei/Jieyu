/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ToastProvider } from '../contexts/ToastContext';
import {
  DesktopTranscriptionAssignTimeDialog,
  parseAssignTime,
  useTranscriptionTiming,
} from './DesktopTranscriptionAssignTimeDialog';

afterEach(cleanup);

it('rejects blank, negative, unsafe or short input', () => {
  for (const [start, end] of [
    ['', '1'],
    ['-1', '1'],
    ['0', '0.009'],
    ['0', '1e20'],
  ]) {
    expect(parseAssignTime(start!, end!)).toBeNull();
  }
  expect(parseAssignTime('1.001', '1.011')).toEqual({ startMs: 1001, endMs: 1011 });
});

it('keeps rejected input, explains media bounds and allows a corrected retry', async () => {
  const save = vi
    .fn<() => Promise<void>>()
    .mockRejectedValueOnce(new Error('edge is outside the media'))
    .mockResolvedValue(undefined);
  render(<DesktopTranscriptionAssignTimeDialog locale="en-US" onCancel={vi.fn()} onSave={save} />);
  fireEvent.change(screen.getByLabelText('Start'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('End'), { target: { value: '99' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save time' }));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/recording/));
  expect((screen.getByLabelText('End') as HTMLInputElement).value).toBe('99');
  fireEvent.change(screen.getByLabelText('End'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save time' }));
  await waitFor(() => expect(save).toHaveBeenLastCalledWith(1000, 2000));
  expect(screen.queryByRole('alert')).toBeNull();
});

it('reports a committed save separately when refresh fails', async () => {
  const call = vi.fn(async () => ({}));
  function Harness() {
    const assign = useTranscriptionTiming(
      'en-US',
      {
        sessionId: 's',
        refresh: async () => {
          throw new Error('refresh failed');
        },
      },
      call,
    );
    return (
      <>
        <button onClick={() => assign.open('u')}>Open</button>
        {assign.dialog}
      </>
    );
  }
  render(
    <ToastProvider>
      <Harness />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
  fireEvent.change(screen.getByLabelText('Start'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('End'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save time' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(
    await screen.findByText(/The time was saved, but the view could not refresh/),
  ).toBeTruthy();
});
