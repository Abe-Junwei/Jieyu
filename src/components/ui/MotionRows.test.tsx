// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { MotionRows } from './MotionRows';

vi.mock('../../hooks/ui/desktopMotion', () => ({
  canMove: () => true,
  move: () => ({ cancel() {}, finished: new Promise(() => {}) }),
}));

function List({ order, scope = 'first' }: { order: string; scope?: string }) {
  const root = useRef<HTMLDivElement>(null);
  return (
    <div ref={root}>
      <MotionRows root={root} selector="span" order={order} scope={scope} />
      {[...order].map((key) => (
        <span key={key}>{key}</span>
      ))}
    </div>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('removes obsolete exit copies on reversal, scope change and unmount', () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 120, 32),
  );
  const { rerender, unmount } = render(<List order="abc" />);
  const exits = () => document.querySelectorAll('[data-motion-exit]');
  rerender(<List order="ac" />);
  expect(exits()).toHaveLength(1);
  rerender(<List order="abc" />);
  expect(exits()).toHaveLength(0);
  rerender(<List order="ac" />);
  rerender(<List order="ac" scope="second" />);
  expect(exits()).toHaveLength(0);
  rerender(<List order="a" scope="second" />);
  expect(exits()).toHaveLength(1);
  unmount();
  expect(exits()).toHaveLength(0);
});
