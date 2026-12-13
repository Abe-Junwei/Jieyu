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
  fireEvent.pointerDown(screen.getByText('Blank canvas'), { button: 2 });
  fireEvent.pointerDown(screen.getByText('Blank canvas'), { button: 0, ctrlKey: true });
  expect(screen.queryByText('Feature panel')).not.toBeNull();
  fireEvent.pointerDown(screen.getByText('Blank canvas'));
  expect(screen.queryByText('Feature panel')).toBeNull();
});
