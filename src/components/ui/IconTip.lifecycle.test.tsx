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
    vi.advanceTimersByTime(400);
  });
  expect(screen.getByText('Add paragraph')).toBeTruthy();
  button.parentElement!.style.opacity = '0';
  fireEvent.pointerMove(screen.getByText('Add paragraph'));
  expect(screen.queryByText('Add paragraph')).toBeNull();
});
