// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ToastProvider, useToast } from '../../contexts/ToastContext';
import { useDesktopFormToast } from './useDesktopFormToast';

afterEach(cleanup);
function Form({ name }: { name: string }) {
  const { showToast, clearToast } = useDesktopFormToast();
  return (
    <>
      <button onClick={() => showToast('Required field', 'error')}>Report {name}</button>
      <button onClick={clearToast}>Correct {name}</button>
    </>
  );
}
function IndependentError() {
  const { showToast } = useToast();
  return (
    <button onClick={() => showToast('Recording unavailable', 'error')}>Report recording</button>
  );
}
function View({ form = true }: { form?: boolean }) {
  return (
    <ToastProvider>
      {form && <Form name="A" />}
      <Form name="B" />
      <IndependentError />
    </ToastProvider>
  );
}
it('keeps identical form errors independent and removes only the corrected or unmounted owner', async () => {
  const view = render(<View />);
  fireEvent.click(screen.getByRole('button', { name: 'Report A' }));
  fireEvent.click(screen.getByRole('button', { name: 'Report B' }));
  expect(screen.getAllByText('Required field')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Report recording' }));
  fireEvent.click(screen.getByRole('button', { name: 'Correct A' }));
  await waitFor(() => expect(screen.getAllByText('Required field')).toHaveLength(1));
  fireEvent.click(screen.getByRole('button', { name: 'Report A' }));
  expect(screen.getAllByText('Required field')).toHaveLength(2);
  view.rerender(<View form={false} />);
  await waitFor(() => expect(screen.getAllByText('Required field')).toHaveLength(1));
  expect(screen.getByText('Recording unavailable')).toBeVisible();
});
