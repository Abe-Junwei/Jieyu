/** @vitest-environment jsdom */
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ToastProvider } from '../contexts/ToastContext';
import { useDesktopManuscriptMediaController } from './useDesktopManuscriptMediaController';

afterEach(cleanup);
function Harness(props: { reject?: boolean }) {
  const [linked, setLinked] = useState(true);
  const [proceed, setProceed] = useState<(() => void) | null>(null);
  const media = useDesktopManuscriptMediaController({
    locale: 'en-US',
    sessionId: 's',
    refresh: async () => undefined,
    leave: (go) => setProceed(() => go),
    desktopCall: async (_session, method) => {
      if (method === 'manuscripts.detachMediaPreview')
        return { id: 'm', mediaId: 'audio', baseline: 'basis', timedUnitCount: 3, pointCount: 2 };
      if (method === 'units.inspectEdit') return { status: 'not-submitted' };
      if (props.reject) throw new Error('manuscript has a running task');
      setLinked(false);
      return {};
    },
  });
  return (
    <>
      <span>{linked ? 'Recording linked' : 'Recording unlinked'}</span>
      <button onClick={() => media.ask('m')}>Unlink</button>
      {proceed ? <button onClick={proceed}>Finish draft</button> : null}
      {media.dialog}
    </>
  );
}
it('1b7 waits for the draft guard and confirmation, preserves the link on cancel', async () => {
  render(
    <ToastProvider>
      <Harness />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Unlink' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Finish draft' }));
  await screen.findByRole('dialog');
  expect(screen.getByRole('dialog').textContent).toContain('3 segment intervals and 2 point times');
  fireEvent.click(screen.getAllByRole('button', { name: 'Cancel' })[1]!);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText('Recording linked')).toBeTruthy();
});
it('1b7 shows a running-task rejection and keeps confirmation open', async () => {
  render(
    <ToastProvider>
      <Harness reject />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Unlink' }));
  fireEvent.click(screen.getByRole('button', { name: 'Finish draft' }));
  await screen.findByRole('dialog');
  fireEvent.click(screen.getByRole('button', { name: 'Confirm unlink' }));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('running task'));
  expect(screen.getByText('Recording linked')).toBeTruthy();
});
it('1b7 keeps the detach operation frozen through unknown outcome and scope change', async () => {
  const ids: string[] = [];
  let available = false;
  let refreshed = 0;
  function Unknown(props: { scope: string }) {
    const media = useDesktopManuscriptMediaController({
      locale: 'en-US',
      sessionId: 's',
      scopeKey: props.scope,
      leave: (go) => go(),
      refresh: async () => {
        refreshed++;
      },
      desktopCall: async (_session, method, args) => {
        if (method === 'manuscripts.detachMediaPreview')
          return { id: 'm', mediaId: 'audio', baseline: 'basis', timedUnitCount: 3, pointCount: 2 };
        if (method === 'units.inspectEdit') throw new Error('receipt unavailable');
        ids.push((args as { operationId: string }).operationId);
        if (!available) throw new Error('lost reply');
        return {};
      },
    });
    return (
      <>
        <button onClick={() => media.ask('m')}>Unlink</button>
        {media.dialog}
      </>
    );
  }
  const view = render(
    <ToastProvider>
      <Unknown scope="first" />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Unlink' }));
  await screen.findByRole('dialog');
  fireEvent.click(screen.getByRole('button', { name: 'Confirm unlink' }));
  await screen.findByRole('alert');
  expect(
    screen
      .getAllByRole('button', { name: 'Cancel' })
      .every((button) => button.hasAttribute('disabled')),
  ).toBe(true);
  view.rerender(
    <ToastProvider>
      <Unknown scope="second" />
    </ToastProvider>,
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  available = true;
  fireEvent.click(screen.getByRole('button', { name: 'Retry save' }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(new Set(ids).size).toBe(1);
  expect(ids).toHaveLength(2);
  expect(refreshed).toBe(0);
});
