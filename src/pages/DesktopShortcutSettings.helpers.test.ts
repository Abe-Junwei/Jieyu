/** @vitest-environment jsdom */
import { expect, it } from 'vitest';
import {
  desktopShortcutEntries,
  sameShortcut,
  shortcutConflict,
} from '../components/settings/DesktopShortcutSettings.helpers';

it('limits configuration to actions routed through the desktop effective keymap', () => {
  expect(desktopShortcutEntries.map((entry) => entry.id)).toEqual([
    'playPause',
    'playSegment',
    'undo',
    'redo',
    'cycleEdge',
    'nudgeEdgeBack',
    'nudgeEdgeForward',
    'nudgeEdgeBackCoarse',
    'nudgeEdgeForwardCoarse',
    'deleteSegment',
  ]);
});
it('matches alternate keys and modifier ordering without mixing distinct combinations', () => {
  expect(sameShortcut('mod+shift+z|mod+y', 'shift+mod+z')).toBe(true);
  expect(sameShortcut('delete|backspace', 'backspace')).toBe(true);
  expect(sameShortcut('mod+z', 'shift+mod+z')).toBe(false);
  expect(sameShortcut('alt+arrowleft', 'arrowleft')).toBe(false);
});
it('checks effective overrides and all default alternatives while excluding the edited action', () => {
  expect(shortcutConflict('playPause', 'mod+y', new Map())?.id).toBe('redo');
  expect(shortcutConflict('playPause', 'space', new Map())).toBeUndefined();
  expect(shortcutConflict('playPause', 'p', new Map([['playSegment', 'p']]))?.id).toBe(
    'playSegment',
  );
  expect(
    shortcutConflict('playPause', 'shift+space', new Map([['playSegment', 'p']])),
  ).toBeUndefined();
});

it('checks effective replay overrides without adding replay to the editable list', () => {
  const overrides = new Map([['replayBack', 'x']]);
  expect(shortcutConflict('deleteSegment', 'x', overrides)?.id).toBe('replayBack');
  expect(shortcutConflict('deleteSegment', 'j', overrides)).toBeUndefined();
  expect(shortcutConflict('deleteSegment', 'ctrl+k', overrides)).toBeUndefined();
  expect(desktopShortcutEntries).toHaveLength(10);
});
