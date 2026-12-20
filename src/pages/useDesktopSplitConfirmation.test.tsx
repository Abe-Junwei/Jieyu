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
      refreshOffer: setOffer,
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

it('replaces an expired split preview and requires record assignments again', async () => {
  const commit = vi.fn();
  const preview = {
    baseline: 'first',
    layers: [{ layerId: 'ly', name: { en: 'Text' }, body: 'abcd', draft: null, baseBody: null }],
    recordFields: [{ unitId: 'u', layerId: 'ly', field: 'actualForm' as const, value: 'Ada' }],
  };
  function Harness() {
    const [offer, setOffer] = useState<SplitOffer | null>({
      preview,
      activeLayerId: 'ly',
      time: 50,
      cutIndex: 2,
      scopeKey: 'first',
      sessionId: 's',
      unitId: 'u',
    });
    return useDesktopSplitConfirmation({
      locale: 'en-US',
      scopeKey: 'first',
      offer,
      dismiss: () => setOffer(null),
      refreshOffer: setOffer,
      onCommitted: commit,
      reload: async () => undefined,
      reportRecordings: () => undefined,
      desktopCall: async (_s, method, args) => {
        if (method === 'units.inspectEdit') return { status: 'not-submitted' };
        if (method === 'units.splitPreview') {
          expect(args).toEqual({ unitId: 'u', time: 50 });
          return {
            ...preview,
            baseline: 'fresh',
            recordFields: [{ ...preview.recordFields[0], value: 'Bea' }],
          };
        }
        const write = args as { baseline: string };
        if (write.baseline === 'first') throw new Error('split record base changed');
        expect(args).toMatchObject({
          baseline: 'fresh',
          recordChoices: [{ unitId: 'u', layerId: 'ly', field: 'actualForm', side: 'right' }],
        });
        return { recordingCount: 0 };
      },
    }).dialog;
  }
  render(<Harness />);
  const confirm = () => screen.getByRole('button', { name: 'Split shared segment' });
  fireEvent.change(screen.getByRole('combobox', { name: /Ada/ }), { target: { value: 'left' } });
  fireEvent.click(confirm());
  await screen.findByText(/The segment changed/);
  expect(confirm()).toBeDisabled();
  expect(commit).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole('combobox', { name: /Bea/ }), { target: { value: 'right' } });
  fireEvent.click(confirm());
  await waitFor(() => expect(commit).toHaveBeenCalledOnce());
});
