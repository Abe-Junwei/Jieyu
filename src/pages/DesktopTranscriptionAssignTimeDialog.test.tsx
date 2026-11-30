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

it('ports the inline controls into the target paragraph and keeps invalid drafts there', async () => {
  const host = document.createElement('div');
  host.id = 'desktop-alignment-editor-u';
  document.body.appendChild(host);
  try {
    render(
      <DesktopTranscriptionAssignTimeDialog
        locale="en-US"
        inline
        unitId="u"
        onCancel={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    expect(host.contains(screen.getByRole('region', { name: 'Assign time' }))).toBe(true);
    expect(screen.queryByRole('heading', { name: 'Assign time' })).toBeNull();
    expect(parseAssignTime('00:17.200', '00:22.000')).toEqual({ startMs: 17200, endMs: 22000 });
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '00:17.200' } });
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '00:17.201' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save time' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(host.contains(screen.getByRole('alert'))).toBe(true);
  } finally {
    host.remove();
  }
});

it('retains the inline input and recovery actions if its unit has already left the queue', () => {
  const host = document.createElement('div');
  host.id = 'desktop-alignment-editor-u';
  document.body.appendChild(host);
  const props = {
    locale: 'en-US' as const,
    inline: true,
    unitId: 'u',
    onCancel: vi.fn(),
    onSave: vi.fn(),
  };
  const view = render(<DesktopTranscriptionAssignTimeDialog {...props} />);
  fireEvent.change(screen.getByLabelText('Start'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('End'), { target: { value: '2' } });
  host.remove();
  view.rerender(<DesktopTranscriptionAssignTimeDialog {...props} frozen />);
  const region = screen.getByRole('region', { name: 'Assign time' });
  expect(region.isConnected).toBe(true);
  expect((screen.getByLabelText('End') as HTMLInputElement).value).toBe('2');
  expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole('button', { name: 'Save time' }) as HTMLButtonElement).disabled).toBe(
    false,
  );
});
