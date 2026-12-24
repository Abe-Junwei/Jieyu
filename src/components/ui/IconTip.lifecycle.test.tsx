/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { IconTipButton, resetIconTips } from './IconTip';
afterEach(() => {
  cleanup();
  resetIconTips();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
it('dismisses a tip when editing elsewhere or when its host becomes invisible', () => {
  vi.useFakeTimers();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(20, 50, 30, 30),
  );
  render(
    <>
      <IconTipButton label="Add paragraph">+</IconTipButton>
      <textarea aria-label="Body" />
    </>,
  );
  const button = screen.getByRole('button');
  fireEvent.focus(button);
  expect(screen.getByText('Add paragraph')).toBeTruthy();
  fireEvent.focusIn(screen.getByRole('textbox'));
  expect(screen.queryByText('Add paragraph')).toBeNull();
  fireEvent.pointerEnter(button);
  act(() => {
    vi.advanceTimersByTime(700);
  });
  expect(screen.getByText('Add paragraph')).toBeTruthy();
  button.parentElement!.style.opacity = '0';
  fireEvent.pointerMove(screen.getByText('Add paragraph'));
  expect(screen.queryByText('Add paragraph')).toBeNull();
});
it('keeps a pointer-transparent tip readable while the pointer crosses its rectangle', () => {
  vi.useFakeTimers();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.classList.contains('jieyu-icon-tip')
      ? new DOMRect(100, 60, 80, 28)
      : new DOMRect(40, 100, 24, 24);
  });
  render(<IconTipButton label="Read without blocking">+</IconTipButton>);
  const button = screen.getByRole('button');
  fireEvent.focus(button);
  fireEvent.pointerLeave(button);
  fireEvent(
    document.body,
    new MouseEvent('pointermove', { bubbles: true, clientX: 120, clientY: 70 }),
  );
  act(() => {
    vi.advanceTimersByTime(500);
  });
  expect(screen.queryByText('Read without blocking')).not.toBeNull();
  fireEvent(
    document.body,
    new MouseEvent('pointermove', { bubbles: true, clientX: 300, clientY: 200 }),
  );
  act(() => {
    vi.advanceTimersByTime(100);
  });
  expect(screen.queryByText('Read without blocking')).toBeNull();
});
