// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ContextMenu } from '../components/ContextMenu';
import { recipientMenu } from './desktopRecipients';
import { transcriptionSpeakerMenuItem } from './desktopTranscriptionSpeakerMenuItem';
import { speakerMenuOrder } from './desktopSpeakerLanes';
import { useSpeakerMenuSnapshot } from './useSpeakerMenuSnapshot';
vi.mock('../ai/config/featureFlags', async (original) => ({
  featureFlags: {
    ...(await original<typeof import('../ai/config/featureFlags')>()).featureFlags,
    desktopInterlocutorsEnabled: true,
  },
}));
afterEach(cleanup);
const people = ['Ada', 'Bee', 'Cy', 'Dee', 'Eve'].map((name, i) => ({
  id: name,
  name,
  code: 'P00' + (i + 1),
}));
const units = [['Ada', 'Bee'], ['Bee'], ['Cy']].map((recipientIds, i) => ({
  id: String(i),
  speakerId: i === 1 ? 'Ada' : 'Dee',
  recipientIds,
  updatedAt: '2026-01-0' + (i + 1),
}));
const open = {};
const close = vi.fn();
function Menu({
  apply,
  rows = units,
  inherited = false,
  loading = false,
  retryRoster,
}: {
  apply: NonNullable<import('./desktopTranscriptionSpeakerMenuItem').RecipientMenu['apply']>;
  rows?: typeof units;
  inherited?: boolean;
  loading?: boolean;
  retryRoster?: () => void;
}) {
  const menu = recipientMenu(
    rows.map((r) => r.id),
    [{ units: rows.map((r) => ({ ...r, parentUnitId: inherited ? 'parent' : null })) }],
    vi.fn(),
  );
  const speakers = useSpeakerMenuSnapshot(open, {
    ...speakerMenuOrder(
      loading
        ? []
        : [
            ...people,
            { id: 'Manual', name: 'Alias', searchName: 'Authorized', manuscriptLastUsed: '' },
          ],
      rows,
    ),
    values: rows.map((r) => r.speakerId),
    currentId: null,
    recipients: { ...menu, apply, rosterLoading: loading, ...(retryRoster ? { retryRoster } : {}) },
    onAssign: vi.fn(),
    onClear: vi.fn(),
  });
  return (
    <ContextMenu
      x={0}
      y={0}
      appearance="desktop-transcription"
      items={[transcriptionSpeakerMenuItem('zh-CN', speakers!)]}
      onClose={close}
    />
  );
}
function show(role = '受话人') {
  fireEvent.mouseEnter(screen.getByRole('menuitem', { name: '会话人' }));
  fireEvent.mouseEnter(screen.getByRole('menuitem', { name: role }));
}
const check = (name: RegExp) => screen.getByRole('menuitemcheckbox', { name });
it('combines current speakers and recipients, narrows by visible code and never assigns a range on empty search', () => {
  const apply = vi.fn(async () => true);
  render(<Menu apply={apply} />);
  show();
  expect(screen.getByRole('group', { name: '当前文稿' }).querySelectorAll('button')).toHaveLength(
    5,
  );
  expect(check(/Ada/).getAttribute('aria-checked')).toBe('mixed');
  const input = screen.getByRole('searchbox');
  fireEvent.change(input, { target: { value: 'Ｐ００２' } });
  expect(check(/Bee/).textContent).toContain('2 / 3');
  expect(screen.getByText(/已隐藏 2/)).toBeTruthy();
  fireEvent.change(input, { target: { value: 'none' } });
  input.focus();
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(input);
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(apply).not.toHaveBeenCalled();
  expect(screen.getByRole('menuitemradio', { name: /全体/ })).toBeTruthy();
});
it('adds only missing recipients, blocks repeated input while pending and advances the basis after success', async () => {
  let finish!: (saved: boolean) => void;
  const apply = vi.fn(
    () =>
      new Promise<boolean>((done) => {
        finish = done;
      }),
  );
  const next = vi.fn(async () => true);
  const view = render(<Menu apply={apply} />);
  show();
  fireEvent.click(check(/Ada/));
  fireEvent.click(check(/Ada/));
  expect(apply).toHaveBeenCalledTimes(1);
  expect(apply).toHaveBeenCalledWith(
    {
      recipientAction: 'add',
      recipientIds: ['Ada'],
      audience: null,
    },
    undefined,
    close,
  );
  view.rerender(<Menu rows={units.map((r) => ({ ...r, recipientIds: ['Ada'] }))} apply={next} />);
  await act(async () => finish(true));
  await waitFor(() => expect(check(/Ada/).getAttribute('aria-disabled')).toBe('false'));
  await waitFor(() => expect(document.querySelector('[aria-busy=true]')).toBeNull());

  fireEvent.click(check(/Ada/));
  expect(next).toHaveBeenCalledWith(
    {
      recipientAction: 'remove',
      recipientIds: ['Ada'],
      audience: null,
    },
    undefined,
    close,
  );
});
it('keeps mixed speaker rows unchecked and disambiguates coverage', () => {
  render(<Menu apply={vi.fn()} />);
  show('说话人');
  expect(
    screen
      .getAllByRole('menuitemradio')
      .every((row) => row.getAttribute('aria-checked') === 'false'),
  ).toBe(true);
  expect(screen.getByRole('menuitemradio', { name: /Dee/ }).textContent).toContain('2 / 3');
});
it('renders inherited addressees without allowing edits', () => {
  const apply = vi.fn();
  render(<Menu inherited apply={apply} />);
  show();
  expect(screen.getByText('清除受话人').closest('button')?.disabled).toBe(true);
  fireEvent.click(screen.getByRole('menuitemradio', { name: /全体/ }));
  fireEvent.click(check(/Ada/));
  expect(apply).not.toHaveBeenCalled();
});
it('prevents IME assignment, supports keyboard navigation and moving to participants', () => {
  const apply = vi.fn();
  render(<Menu apply={apply} />);
  show();
  const input = screen.getByRole('searchbox');
  fireEvent.change(input, { target: { value: 'Cy' } });
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
  expect(apply).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(check(/Cy/));
  const manage = vi.fn();
  window.addEventListener('jieyu:manage-participants', manage, { once: true });
  fireEvent.click(screen.getByRole('menuitem', { name: '管理参与者' }));
  expect(manage).toHaveBeenCalledOnce();
});

it('restores the conflict batch, search and triggering row in the same scope only', async () => {
  const { useResumeInterlocutor } = await import('./useResumeInterlocutor');
  const targets = units.map((row) => row.id);
  const calls = vi.fn(async () => false);
  function Panel({ scope }: { scope: string }) {
    const restore = useResumeInterlocutor(
      scope,
      'zh-CN',
      [{ units }],
      speakerMenuOrder(people, units),
      (_id, ids) => ({ ...recipientMenu(ids, [{ units }], vi.fn()), apply: calls }),
    );
    return (
      <>
        <button
          onClick={() =>
            restore.recipients('0', targets).resume?.({
              recipient: true,
              label: '受话人',
              personId: 'Ada',
              query: 'P001',
              x: 0,
              y: 0,
            })
          }
        >
          Return
        </button>
        {restore.menu}
      </>
    );
  }
  const view = render(<Panel scope="alpha" />);
  fireEvent.click(screen.getByRole('button', { name: 'Return' }));
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('P001');
  await waitFor(() => expect(document.activeElement).toBe(check(/Ada/)));
  expect(screen.getByText('已选 3 段')).toBeTruthy();
  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  document.body.append(dialog);
  try {
    fireEvent.mouseDown(dialog);
    expect(check(/Ada/)).toBeTruthy();
  } finally {
    dialog.remove();
  }
  view.rerender(<Panel scope="beta" />);
  expect(screen.queryByRole('searchbox')).toBeNull();
});

it('waits for committed rows to reach the rendered model before enabling another assignment', async () => {
  const written = units.map((row) => ({
    ...row,
    interlocutorRevision: 3,
    updatedAt: 'just written',
    layerId: 'tx',
    parentUnitId: null,
    recipientIds: ['Ada'],
  }));
  const apply = vi.fn(async () => written);
  const next = vi.fn(async () => false);
  const view = render(<Menu apply={apply} />);
  show();
  await act(async () => fireEvent.click(check(/Ada/)));
  view.rerender(
    <Menu rows={written.map((row) => ({ ...row, interlocutorRevision: 2 }))} apply={next} />,
  );
  expect(check(/Ada/).getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(check(/Ada/));
  expect(next).not.toHaveBeenCalled();
  view.rerender(<Menu rows={written} apply={next} />);
  await waitFor(() => expect(check(/Ada/).getAttribute('aria-disabled')).toBe('false'));
  fireEvent.click(check(/Ada/));
  expect(next).toHaveBeenCalledOnce();
});
it('cannot assign or clear a speaker on inherited children using mouse or keyboard', () => {
  const apply = vi.fn();
  render(<Menu inherited apply={apply} />);
  show('说话人');
  expect(screen.queryByText('清除说话人')).toBeNull();
  expect(screen.getByText(/继承自父语段/)).toBeTruthy();
  const item = screen.getByRole('menuitemradio', { name: /Ada/ });
  expect(item.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(item);
  fireEvent.keyDown(item, { key: 'Enter' });
  expect(apply).not.toHaveBeenCalled();
});
it('groups manual members once and searches permitted names without rendering them', () => {
  render(<Menu apply={vi.fn()} />);
  show();
  const input = screen.getByRole('searchbox');
  for (const value of ['Authorized', 'Alias']) {
    fireEvent.change(input, { target: { value } });
    expect(check(/Alias/).closest('[role=group]')?.getAttribute('aria-label')).toBe('当前文稿');
    expect(screen.queryByText(/Authorized/)).toBeNull();
  }
});

it('uses the first ready roster for a menu opened during a delayed read and freezes that basis until a write', async () => {
  const empty = vi.fn(async () => false);
  const ready = vi.fn(async () => false);
  const changed = vi.fn(async () => false);
  const retry = vi.fn();
  const view = render(<Menu loading retryRoster={retry} apply={empty} />);
  show();
  expect(screen.queryByRole('menuitemcheckbox', { name: /Ada/ })).toBeNull();
  fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'ArrowDown' });
  expect(document.activeElement?.textContent).toBe('重试');
  fireEvent.click(screen.getByText('重试'));
  expect(retry).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(screen.getByRole('searchbox'));
  view.rerender(<Menu apply={ready} />);
  await screen.findByRole('menuitemcheckbox', { name: /Ada/ });
  view.rerender(<Menu apply={changed} />);
  await act(async () => fireEvent.click(check(/Ada/)));
  expect(ready).toHaveBeenCalledWith(
    expect.objectContaining({ recipientIds: ['Ada'] }),
    undefined,
    close,
  );
  expect(empty).not.toHaveBeenCalled();
  expect(changed).not.toHaveBeenCalled();
});

it('keeps search focus throughout composition even without a native composing flag', () => {
  const apply = vi.fn();
  render(<Menu apply={apply} />);
  show();
  const input = screen.getByRole('searchbox', { name: '搜索姓名、化名或编号' });
  input.focus();
  fireEvent.compositionStart(input);
  fireEvent.change(input, { target: { value: 'Cy' } });
  for (const key of ['ArrowDown', 'Enter', 'Escape']) {
    fireEvent.keyDown(input, { key });
    expect(document.activeElement).toBe(input);
  }
  expect(apply).not.toHaveBeenCalled();
  fireEvent.compositionEnd(input);
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(check(/Cy/));
});
