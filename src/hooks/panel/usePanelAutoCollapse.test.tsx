// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { useRef, useState } from 'react';
import { usePanelAutoCollapse } from './usePanelAutoCollapse';

afterEach(cleanup);

function Panel() {
  const boundaryRef = useRef<HTMLDivElement>(null);
  const [isCollapsed, setIsCollapsed] = useState(false);
  usePanelAutoCollapse({
    boundaryRef,
    isCollapsed,
    setIsCollapsed,
    panelSelector: 'aside',
    ignoreInteractiveElements: true,
  });
  return (
    <div ref={boundaryRef}>
      {!isCollapsed && <aside>Feature panel</aside>}
      <details>
        <summary>
          <span>Views</span>
        </summary>
        <button>Split view</button>
      </details>
      <div>Blank canvas</div>
    </div>
  );
}

it('keeps the panel while native view controls are used and still collapses on blank canvas', () => {
  render(<Panel />);
  fireEvent.pointerDown(screen.getByText('Views'));
  expect(screen.queryByText('Feature panel')).not.toBeNull();
  fireEvent.pointerDown(screen.getByText('Split view'));
  expect(screen.queryByText('Feature panel')).not.toBeNull();
  fireEvent.pointerDown(screen.getByText('Blank canvas'));
  expect(screen.queryByText('Feature panel')).toBeNull();
});

it('keeps the layout stable for context-menu and middle-button gestures', () => {
  render(<Panel />);
  const canvas = screen.getByText('Blank canvas');
  for (const button of [2, 1]) {
    fireEvent(canvas, new MouseEvent('pointerdown', { bubbles: true, button }));
    expect(screen.queryByText('Feature panel')).not.toBeNull();
  }
  fireEvent(canvas, new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
  expect(screen.queryByText('Feature panel')).toBeNull();
});
