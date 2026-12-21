/** @vitest-environment jsdom */
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useDesktopSplitConfirmation, type SplitOffer } from './useDesktopSplitConfirmation';
afterEach(cleanup);
const field = {
  id: 'count',
  fieldType: 'number',
  name: { en: 'Count' },
  targetType: 'unit',
  required: true,
  sortOrder: 1,
  revision: 1,
  createdAt: '',
  updatedAt: '',
  options: [],
} as const;

it('1b7 unknown split keeps one ID and field values after scope change without refreshing another manuscript', async () => {
  const ids: string[] = [],
    refreshed = vi.fn();
  let available = false;
  const initial: SplitOffer = {
    unitId: 'u',
    time: null,
    sessionId: 's',
    scopeKey: 'first',
    preview: {
      baseline: 'base',
      missingRightUnits: [{ unitId: 'u', layerName: { en: 'root' }, text: 'abcd' }],
      missingRightFields: [{ ...field, options: [] }],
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
          rightFieldValues: { u: { count: 0 } },
        });
        if (!available) throw new Error('lost reply');
        return { recordingCount: 0 };
      },
    });
    return result.dialog;
  }
  const view = render(<Harness scope="first" />);
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: 'Split segment' }));
  await screen.findByRole('alert');
  expect(screen.getByRole('spinbutton')).toBeDisabled();
  view.rerender(<Harness scope="other" />);
  expect(screen.queryByRole('dialog')).toBeNull();
  available = true;
  fireEvent.click(screen.getByRole('button', { name: 'Retry save' }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(ids).toHaveLength(2);
  expect(new Set(ids).size).toBe(1);
  expect(refreshed).not.toHaveBeenCalled();
});

it('requires a fresh field value after a stale baseline and supports cancellation', async () => {
  const commit = vi.fn();
  const preview = {
    baseline: 'first',
    missingRightUnits: [
      { unitId: 'u', layerName: { en: 'root' }, text: 'abc' },
      { unitId: 'child', layerName: { en: 'child' }, text: 'xy' },
    ],
    layers: [],
    missingRightFields: [{ ...field, options: [] }],
  };
  const call = vi.fn(async (_s: string, method: string, args: unknown) => {
    if (method === 'units.inspectEdit') return { status: 'not-submitted' };
    if (method === 'units.splitPreview') return { ...preview, baseline: 'fresh' };
    if ((args as { baseline: string }).baseline === 'first') throw new Error('split base changed');
    return { recordingCount: 0 };
  });
  function Harness() {
    const [offer, setOffer] = useState<SplitOffer | null>({
      unitId: 'u',
      sessionId: 's',
      scopeKey: 'first',
      time: 50,
      preview,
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
      desktopCall: call,
    }).dialog;
  }
  const first = render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(call).not.toHaveBeenCalled();
  first.unmount();
  render(<Harness />);
  const confirm = () => screen.getByRole('button', { name: 'Split segment' });
  expect(confirm()).toBeDisabled();
  const fill = () => {
    const fields = screen.getAllByRole('spinbutton');
    fireEvent.change(fields[0]!, { target: { value: '2' } });
    expect(confirm()).toBeDisabled();
    fireEvent.change(fields[1]!, { target: { value: '4' } });
  };
  fill();
  fireEvent.click(confirm());
  await screen.findByText(/The segment or fields changed/);
  expect(confirm()).toBeDisabled();
  expect(commit).not.toHaveBeenCalled();
  fill();
  fireEvent.click(confirm());
  await waitFor(() => expect(commit).toHaveBeenCalledOnce());
  expect(call).toHaveBeenLastCalledWith(
    's',
    'units.split',
    expect.objectContaining({
      baseline: 'fresh',
      rightFieldValues: { u: { count: 2 }, child: { count: 4 } },
    }),
  );
});
