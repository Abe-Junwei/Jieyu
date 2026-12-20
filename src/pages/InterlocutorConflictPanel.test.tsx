// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { InterlocutorConflictPanel } from './InterlocutorConflictPanel';
import type { AssignmentInput } from './desktopRecipients';

afterEach(cleanup);
const text = 'Long dialogue '.repeat(30).trim();
const rows = [12, 13, 14].map((index, i) => ({
  id: String(index),
  index,
  startTime: 8.75 + i,
  endTime: 9.25 + i,
  timed: i !== 1,
  previousId: 'private-id',
  afterIds: ['other'],
  resolved: i === 1,
}));
const units = rows.map(({ id }, i) => ({
  id,
  updatedAt: 'now',
  speakerId: 'private-id',
  recipientIds: i === 1 ? [] : ['other', 'missing-id'],
  text: i ? '  ' : text,
}));
function input(name: string): AssignmentInput {
  return {
    manuscriptId: 'm',
    selectedUnitIds: ['12'],
    layers: [{ id: 'layer', units }],
    speakers: [
      { id: 'private-id', name, searchName: 'Hidden real name' },
      { id: 'other', name: 'P002' },
    ].map((person) => ({ ...person, updatedAt: 'now', profileRevision: 1, revisions: {} })),
  };
}
function controls() {
  return {
    locate: vi.fn(),
    review: vi.fn(),
    close: vi.fn(),
    rows,
    current: 0,
    input: input('Alias'.repeat(100)),
  };
}
it('aligns each segment with its own text, timing and freshly projected role names', () => {
  const props = controls();
  const view = render(<InterlocutorConflictPanel {...props} locale="zh-CN" />);
  const panel = screen.getByRole('region', { name: '冲突语段' });
  const [first, second] = panel.querySelectorAll<HTMLElement>('.selected-interlocutor-row');
  expect(within(first!).getByText('00:00:08.750')).toBeTruthy();
  expect(within(first!).getByText(text)).toBeTruthy();
  expect([...first!.querySelectorAll('dt,dd')].map((el) => el.textContent)).toEqual([
    '说话人',
    'Alias'.repeat(100),
    '受话人',
    'P002',
  ]);
  expect(within(second!).getByText('暂无正文')).toBeTruthy();
  expect(within(second!).getByText('未指定')).toBeTruthy();
  expect(within(second!).queryByText(/00:00:/)).toBeNull();
  expect(panel.innerHTML).not.toMatch(/Hidden real name|private-id|missing-id/);
  view.rerender(<InterlocutorConflictPanel {...props} input={input('P001')} locale="zh-CN" />);
  expect(panel.innerHTML).not.toMatch(/Alias|Hidden real name|private-id|missing-id/);
  expect(within(first!).getByText('P001')).toBeTruthy();
});
it('moves keyboard focus to the located segment, skips resolved rows and returns without another assignment', () => {
  const props = controls();
  const view = render(<InterlocutorConflictPanel {...props} locale="en-US" />);
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
  expect(screen.getByRole('status').textContent).toBe('Resolved 1 / 3');
  expect(button('Previous').disabled).toBe(true);
  expect(document.activeElement).toBe(button('Segment 12'));
  fireEvent.click(button('Next'));
  expect(props.locate).toHaveBeenCalledWith(2);
  view.rerender(<InterlocutorConflictPanel {...props} current={2} locale="en-US" />);
  expect(document.activeElement).toBe(button('Segment 14'));
  expect(button('Next').disabled).toBe(true);
  fireEvent.click(button('Previous'));
  expect(props.locate).toHaveBeenLastCalledWith(1);
  fireEvent.contextMenu(button('Segment 13'));
  expect(props.review).not.toHaveBeenCalled();
  fireEvent.click(button('Reassign segment'));
  expect(props.review).toHaveBeenCalledWith(2);
  view.rerender(<InterlocutorConflictPanel {...props} current={1} locale="en-US" />);
  expect(screen.queryByText('Reassign segment')).toBeNull();
  fireEvent.click(button('Return to selection'));
  expect(props.close).toHaveBeenCalledOnce();
  expect(props.review).toHaveBeenCalledOnce();
});

it('handles each row hit once and only reassigns pending segments on context menu', () => {
  const props = controls();
  const view = render(<InterlocutorConflictPanel {...props} locale="en-US" />);
  const [first, resolved, last] = view.container.querySelectorAll<HTMLElement>(
    '.selected-interlocutor-row',
  );
  const segment = within(first!).getByRole('button', { name: 'Segment 12' });
  expect(segment.getAttribute('aria-current')).toBe('true');
  expect(first!.dataset.current).toBe('true');
  for (const target of [
    first!,
    within(first!).getByText(text),
    within(first!).getByText('00:00:08.750'),
    within(first!).getByText('P002'),
    within(first!).getByText('Pending'),
    segment,
  ]) {
    props.locate.mockClear();
    props.review.mockClear();
    fireEvent.click(target);
    expect(props.locate.mock.calls).toEqual([[0]]);
    expect(props.review).not.toHaveBeenCalled();
    expect(fireEvent.contextMenu(target)).toBe(false);
    expect(props.review.mock.calls).toEqual([[0]]);
    expect(props.locate).toHaveBeenCalledOnce();
  }
  props.review.mockClear();
  const empty = within(resolved!).getByText('No transcript');
  fireEvent.click(empty);
  expect(props.locate).toHaveBeenLastCalledWith(1);
  expect(fireEvent.contextMenu(empty)).toBe(false);
  expect(props.review).not.toHaveBeenCalled();
  fireEvent.click(within(last!).getByText('Addressee'));
  expect(props.locate).toHaveBeenLastCalledWith(2);
  view.rerender(<InterlocutorConflictPanel {...props} current={2} locale="en-US" />);
  expect(document.activeElement).toBe(within(last!).getByRole('button', { name: 'Segment 14' }));
  expect(segment.getAttribute('aria-current')).toBe('false');
  expect(last!.dataset.current).toBe('true');
  fireEvent.contextMenu(within(last!).getByText('No transcript'));
  expect(props.review.mock.calls).toEqual([[2]]);
});
