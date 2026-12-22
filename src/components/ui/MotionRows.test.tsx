// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { move } from '../../hooks/ui/desktopMotion';
import { MotionRows } from './MotionRows';

vi.mock('../../hooks/ui/desktopMotion', () => ({
  canMove: () => true,
  move: vi.fn(() => ({ playState: 'running', cancel() {}, finished: new Promise(() => {}) })),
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

it('starts a removed row at its visible opacity when its entry is interrupted', () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 120, 32),
  );
  const { rerender, getByText } = render(<List order="a" />);
  rerender(<List order="ab" />);
  // Stand in for the computed value halfway through the entry animation in jsdom.
  getByText('b').style.opacity = '0.55';
  rerender(<List order="a" />);
  const copy = document.querySelector('[data-motion-exit]');
  expect(copy).toHaveTextContent('b');
  expect(move).toHaveBeenCalledWith(copy, [{ opacity: 0.55 }, { opacity: 0 }]);
});
