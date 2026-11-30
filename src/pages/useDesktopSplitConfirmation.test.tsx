/** @vitest-environment jsdom */
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useDesktopSplitConfirmation, type SplitOffer } from './useDesktopSplitConfirmation';
afterEach(cleanup);
it('1b7 unknown split keeps one ID and explicit child cut after scope change without refreshing another manuscript', async () => {
  const ids: string[] = [],
    refreshed = vi.fn();
  let available = false;
  const initial: SplitOffer = {
    unitId: 'u',
    time: null,
    activeLayerId: 'ly',
    cutIndex: 2,
    sessionId: 's',
    scopeKey: 'first',
    preview: {
      baseline: 'base',
      children: [{ id: 'child', layerId: 'sub', text: 'child' }],
      layers: [{ layerId: 'ly', name: { und: 'Text' }, body: 'abcd', draft: null, baseBody: null }],
    },
  };
  function Harness(props: { scope: string }) {
    const [offer, setOffer] = useState<SplitOffer | null>(initial);
    const result = useDesktopSplitConfirmation({
      locale: 'en-US',
      scopeKey: props.scope,
      offer,
      dismiss: () => setOffer(null),
      onCommitted: refreshed,
      reload: refreshed,
      reportRecordings: () => undefined,
      desktopCall: async (_s, method, args) => {
        if (method === 'units.inspectEdit') throw new Error('receipt offline');
        ids.push((args as { operationId: string }).operationId);
        expect(args).toMatchObject({
          childSplitIndex: 1,
          formalCuts: [{ layerId: 'ly', cutIndex: 2 }],
        });
        if (!available) throw new Error('lost reply');
        return { recordingCount: 0 };
      },
    });
    return result.dialog;
  }
  const view = render(<Harness scope="first" />);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Split shared segment' }));
  await screen.findByRole('alert');
  expect(screen.getByRole('combobox')).toBeDisabled();
  view.rerender(<Harness scope="other" />);
  expect(screen.queryByRole('dialog')).toBeNull();
  available = true;
  fireEvent.click(screen.getByRole('button', { name: 'Retry save' }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(ids).toHaveLength(2);
  expect(new Set(ids).size).toBe(1);
  expect(refreshed).not.toHaveBeenCalled();
});
