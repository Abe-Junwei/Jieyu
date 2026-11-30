/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { restoreBody } from './DesktopTranscriptionLayerRows';
vi.mock('../ai/config/featureFlags', () => ({
  featureFlags: { desktopTranscriptionUntimedEnabled: true },
}));
afterEach(cleanup);
it('1b7 Enter is limited to untimed owning rows; Shift+Enter and IME preserve native editing, Escape restores all lines', () => {
  const next = vi.fn(),
    edit = vi.fn(),
    stop = vi.fn();
  const unit = { id: 'u', startTime: 0, endTime: 1, text: 'saved\nbody', timed: false };
  function Editor(props: { timed: boolean; owning: boolean }) {
    return (
      <textarea
        aria-label="Body"
        defaultValue="draft\nbody"
        onKeyDown={(event) =>
          restoreBody(
            edit,
            'ly/u',
            { ...unit, timed: props.timed },
            event,
            stop,
            props.owning ? next : undefined,
          )
        }
      />
    );
  }
  const view = render(<Editor timed={false} owning />);
  const field = screen.getByRole('textbox');
  expect(fireEvent.keyDown(field, { key: 'Enter', shiftKey: true })).toBe(true);
  expect(fireEvent.keyDown(field, { key: 'Enter', isComposing: true })).toBe(true);
  expect(fireEvent.keyDown(field, { key: 'Escape', isComposing: true })).toBe(true);
  expect(next).not.toHaveBeenCalled();
  expect(edit).not.toHaveBeenCalled();
  expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(false);
  expect(next).toHaveBeenCalledOnce();
  fireEvent.keyDown(field, { key: 'Escape' });
  expect(edit).toHaveBeenCalledWith('ly/u', 'saved\nbody', 'saved\nbody');
  expect(stop).toHaveBeenCalledOnce();
  view.rerender(<Editor timed owning />);
  expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(true);
  view.rerender(<Editor timed={false} owning={false} />);
  expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(true);
  expect(next).toHaveBeenCalledOnce();
});
