import { EventEmitter } from 'node:events';
import type { WebContents } from 'electron';
import { expect, it, vi } from 'vitest';
import { routeHistoryKeys } from './projectHistoryShortcut';

it('only bypasses the macOS edit accelerator for project undo and redo, resetting on release and blur', () => {
  const set = vi.fn();
  const contents = Object.assign(new EventEmitter(), { setIgnoreMenuShortcuts: set });
  let history = false;
  routeHistoryKeys(contents as unknown as WebContents, () => history);
  const key = (extra = {}) =>
    contents.emit('before-input-event', {}, { type: 'keyDown', key: 'z', meta: true, ...extra });
  key();
  history = true;
  key({ alt: true });
  key({ control: true });
  key({ isComposing: true });
  key({ key: 'c' });
  expect(set).not.toHaveBeenCalled();
  key();
  key({ isAutoRepeat: true });
  key({ type: 'keyUp' });
  key({ shift: true, key: 'Z' });
  contents.emit('blur');
  key();
  key({ key: 'v' });
  expect(set.mock.calls).toEqual([[true], [false], [true], [false], [true], [false]]);
});
