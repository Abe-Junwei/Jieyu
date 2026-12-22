// @vitest-environment jsdom
import { waitFor, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { featureFlags } from '../ai/config/featureFlags';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { DesktopDashboardEntry } from './DesktopDashboardEntry';
import { useDashboardBatchSelection } from './useDashboardBatchSelection';

vi.mock('../contexts/ToastContext', () => ({ useToast: () => ({ dismissToast: vi.fn() }) }));
vi.mock('./FieldworkBatchDialog', () => ({
  FieldworkBatchDialog: ({
    items,
    onClose,
  }: {
    items: { id: string }[];
    onClose: (saved: boolean) => void;
  }) => (
    <div role="dialog">
      {items.map((item) => item.id).join(',')}
      <button onClick={() => onClose(false)}>Cancel</button>
      <button onClick={() => onClose(true)}>Save</button>
    </div>
  ),
}));
const host: DesktopReadHost = {
  projectReadEnabled: true,
  chooseDesktopFolder: async () => ({ cancelled: true }),
  desktopCall: async () => null,
  desktopMediaUrl: async () => ({ url: '' }),
};
const refresh = vi.fn(async () => null);
const open = vi.fn(),
  menu = vi.fn();
beforeAll(() => preloadLocaleDictionary('en-US'));
beforeEach(() => {
  const { desktopParticipantsEnabled, desktopFieldworkPanelsEnabled } = featureFlags;
  Object.assign(featureFlags, {
    desktopParticipantsEnabled: true,
    desktopFieldworkPanelsEnabled: true,
  });
  return () => {
    Object.assign(featureFlags, { desktopParticipantsEnabled, desktopFieldworkPanelsEnabled });
  };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
function Grid({
  sessionId = 's',
  filter = '',
  list = false,
  asset = false,
  rows = ['A', 'B'],
}: {
  sessionId?: string;
  filter?: string;
  list?: boolean;
  asset?: boolean;
  rows?: string[];
}) {
  const batch = useDashboardBatchSelection({
    sessionId,
    kind: asset ? 'asset' : 'manuscript',
    filter,
    host,
    disabled: false,
    select: (ids) => rows.filter((id) => ids.has(id)).map((id) => ({ id, name: id })),
    refresh,
  });
  return (
    <>
      {batch.button}
      {batch.notice}
      {batch.dialog}
      <ul>
        {rows.map((id) => (
          <DesktopDashboardEntry
            asset={asset}
            key={id}
            id={id}
            title={id}
            kind="text"
            icon="FilePenLine"
            list={list}
            selection={batch.selection}
            onOpen={open}
            onMenu={menu}
          >
            {null}
          </DesktopDashboardEntry>
        ))}
      </ul>
    </>
  );
}
function view(props: Parameters<typeof Grid>[0] = {}) {
  return (
    <LocaleProvider locale="en-US">
      <Grid {...props} />
    </LocaleProvider>
  );
}
const action = (name: string) => screen.getByRole('button', { name });
const select = (name: string) => screen.getByRole('checkbox', { name: 'Select ' + name });
it.each([true, false])(
  'freezes explicit selection, separates checkbox and row actions, clears only after save (asset=%s)',
  (asset) => {
    const ui = render(view({ asset }));
    expect(screen.queryByText(/Batch edit/)).toBeNull();
    fireEvent.click(select('B'));
    expect(open).not.toHaveBeenCalled();
    ui.rerender(view({ asset, list: true }));
    expect(select('B')).toBeChecked();
    fireEvent.keyDown(select('B'), { key: 'F10', shiftKey: true });
    expect(menu).toHaveBeenCalledTimes(1);
    fireEvent.click(action('A'));
    expect(open).toHaveBeenCalledTimes(1);
    fireEvent.click(action('Batch edit (1)'));
    expect(screen.getByRole('dialog')).toHaveTextContent('B');
    fireEvent.click(action('Cancel'));
    expect(select('B')).toBeChecked();
    fireEvent.click(select('A'));
    fireEvent.click(action('Batch edit (2)'));
    ui.rerender(view({ asset, rows: ['B'] }));
    expect(screen.getByRole('dialog')).toHaveTextContent('A,B');
    fireEvent.click(action('Save'));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(select('B')).not.toBeChecked();
  },
);
it('does not carry filtered or cross-session selections', () => {
  const ui = render(view());
  fireEvent.click(select('A'));
  ui.rerender(view({ filter: 'A' }));
  expect(select('A')).not.toBeChecked();
  fireEvent.click(select('B'));
  fireEvent.click(action('Batch edit (1)'));
  ui.rerender(view({ filter: 'A', sessionId: 'other' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText(/Batch edit/)).toBeNull();
});
it.each(['desktopParticipantsEnabled', 'desktopFieldworkPanelsEnabled'])(
  'hides batch actions with %s disabled',
  (flag) => {
    Object.assign(featureFlags, { [flag]: false });
    render(view());
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByText(/Batch edit/)).toBeNull();
  },
);

it('clears a stale selection together and tells the user to select again', () => {
  const ui = render(view());
  fireEvent.click(select('A'));
  fireEvent.click(select('B'));
  ui.rerender(view({ rows: ['B'] }));
  expect(screen.queryByText(/Batch edit/)).toBeNull();
  expect(select('B')).not.toBeChecked();
  expect(screen.getByRole('status')).toBeVisible();
  fireEvent.click(select('B'));
  expect(screen.queryByRole('status')).toBeNull();
  expect(action('Batch edit (1)')).toBeEnabled();
});

it('returns focus to the list when a focused action disappears', async () => {
  const ui = render(view());
  fireEvent.click(select('B'));
  action('Batch edit (1)').focus();
  ui.rerender(view({ filter: 'reset' }));
  await waitFor(() => expect(select('B')).toHaveFocus());
});
