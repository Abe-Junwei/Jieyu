// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { RecipientSelection } from '../desktop/speakerAssignmentBasis';
import { InterlocutorPicker } from './InterlocutorPicker';
import { recipientMenu } from './desktopRecipients';
import { recipientItems, type RecipientMenu } from './desktopTranscriptionSpeakerMenuItem';
import type { PickerLocation } from './useResumeInterlocutor';

afterEach(cleanup);
const roster = [
  { id: 'ada', name: 'Ada'.repeat(100), code: 'P001', searchName: 'Protected name' },
  { id: 'lin', name: 'Lin', code: 'P002' },
];
function menu(scopes: RecipientSelection['audience'][], write = vi.fn()) {
  const units = scopes.map((audience, index) => ({
    id: String(index),
    audience,
    recipientIds: audience ? [] : ['ada'],
  }));
  return recipientMenu(
    units.map((u) => u.id),
    [{ units }],
    write,
  );
}
function picker(recipients: RecipientMenu, initial?: PickerLocation) {
  return (
    <InterlocutorPicker
      recipient
      label="Addressee"
      locale="en-US"
      close={vi.fn()}
      {...(initial && { initial })}
      speakers={{
        recent: roster,
        rest: [],
        currentId: null,
        recipients,
        onAssign: vi.fn(),
        onClear: vi.fn(),
      }}
    />
  );
}
const radio = (name: RegExp) => screen.getByRole('menuitemradio', { name });
const clear = () => screen.getByRole('menuitem', { name: 'Clear addressees' });

it('separates tri-state people from mutually exclusive scopes, retaining coverage in both groups', async () => {
  const apply = vi.fn(async () => true);
  const view = render(picker({ ...menu([null, 'everyone', 'unknown']), apply }));
  const scopes = screen.getByRole('group', { name: 'Special scope · replaces people' });
  expect(within(scopes).getAllByRole('menuitemradio')).toHaveLength(2);
  expect(within(scopes).queryByRole('menuitemcheckbox')).toBeNull();
  expect(screen.getAllByRole('menuitemcheckbox')).toHaveLength(2);
  const ada = screen.getByRole('menuitemcheckbox', { name: /Ada/ });
  expect(ada.getAttribute('aria-checked')).toBe('mixed');
  expect(ada.textContent).toContain('1/3');
  expect(view.container.innerHTML).not.toContain('Protected name');
  for (const item of within(scopes).getAllByRole('menuitemradio')) {
    expect(item.getAttribute('aria-checked')).toBe('false');
    expect(item.textContent).toContain('1/3');
  }
  fireEvent.click(radio(/Everyone/));
  expect(apply).toHaveBeenCalledWith(
    { recipientIds: [], audience: 'everyone' },
    undefined,
    expect.any(Function),
  );
  view.rerender(picker({ ...menu(['everyone', 'everyone', 'everyone']), apply }));
  await waitFor(() => expect(ada.getAttribute('aria-disabled')).toBe('false'));
  expect(ada.getAttribute('aria-checked')).toBe('false');
  expect(radio(/Everyone/).getAttribute('aria-checked')).toBe('true');
  expect(radio(/Unknown/).getAttribute('aria-checked')).toBe('false');
  fireEvent.click(radio(/Everyone/));
  expect(apply).toHaveBeenCalledTimes(1);
  fireEvent.click(ada);
  expect(apply).toHaveBeenLastCalledWith(
    { recipientAction: 'add', recipientIds: ['ada'], audience: null },
    undefined,
    expect.any(Function),
  );
});
it.each(['everyone', 'unknown'] as const)(
  'retains %s until explicit clear on both menu paths',
  (audience) => {
    const write = vi.fn();
    const apply = vi.fn(async () => true);
    const recipients = menu([audience, audience], write);
    const other = audience === 'everyone' ? 'unknown' : 'everyone';
    const name = audience === 'everyone' ? 'Everyone present' : 'Unknown';
    const items = recipientItems('en-US', recipients, roster);
    items.find((item) => item.label === name)?.onClick?.();
    expect(write).not.toHaveBeenCalled();
    recipients.scope(other);
    expect(write).toHaveBeenCalledWith({ recipientIds: [], audience: other });
    recipients.scope(null);
    expect(write).toHaveBeenLastCalledWith({ recipientIds: [], audience: null });
    render(picker({ ...recipients, apply }));
    fireEvent.click(screen.getByRole('menuitemradio', { name }));
    expect(apply).not.toHaveBeenCalled();
    fireEvent.click(clear());
    expect(apply).toHaveBeenCalledWith(
      { recipientIds: [], audience: null },
      undefined,
      expect.any(Function),
    );
  },
);
it('keeps Enter safe on empty search and restores the focused scope after a failed assignment', async () => {
  const resume = vi.fn<(initial: PickerLocation) => void>();
  const apply = vi.fn<NonNullable<RecipientMenu['apply']>>(async (_change, restore) => {
    restore?.();
    return false;
  });
  const recipients = { ...menu([null]), apply, resume };
  const view = render(picker(recipients));
  const input = screen.getByRole('searchbox');
  input.focus();
  fireEvent.change(input, { target: { value: 'nothing' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(apply).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: 'ArrowUp' });
  expect(document.activeElement).toBe(clear());
  fireEvent.keyDown(clear(), { key: 'Home' });
  expect(document.activeElement).toBe(radio(/Everyone/));
  fireEvent.keyDown(radio(/Everyone/), { key: 'ArrowDown' });
  expect(document.activeElement).toBe(radio(/Unknown/));
  fireEvent.click(radio(/Unknown/));
  expect(resume).toHaveBeenCalledWith(
    expect.objectContaining({ query: 'nothing', command: 'unknown' }),
  );
  view.unmount();
  render(picker(recipients, resume.mock.calls[0]![0]));
  await waitFor(() => expect(document.activeElement).toBe(radio(/Unknown/)));
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('nothing');
});

it('keeps focus inside the picker when the clear command becomes disabled', async () => {
  const apply = vi.fn(async () => true);
  const view = render(picker({ ...menu(['unknown']), apply }));
  clear().focus();
  fireEvent.click(clear());
  const inactive = { ...menu([null]), counts: new Map<string, number>(), active: false, apply };
  view.rerender(picker(inactive));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('searchbox')));
  expect(clear().hasAttribute('disabled')).toBe(true);
});
