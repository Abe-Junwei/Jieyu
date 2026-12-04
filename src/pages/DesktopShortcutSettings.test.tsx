/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { preloadLocaleDictionary } from '../i18n';
import {
  loadUserOverrides,
  removeUserOverride,
  saveUserOverride,
} from '../services/KeybindingService';
import { playbackKeyAction } from '../desktop/playbackKeys';
import { edgeKeyAction } from '../desktop/edgeKeys';
import { DesktopSettingsDialog } from './DesktopSettingsDialog';

beforeAll(() => preloadLocaleDictionary('en-US'));
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

function openSettings() {
  const onClose = vi.fn();
  const result = render(
    <DesktopSettingsDialog
      isOpen
      onClose={onClose}
      locale="en-US"
      themeMode="light"
      onThemeChange={vi.fn()}
      onLocaleChange={vi.fn()}
      fontScale={1}
      fontScaleMode="manual"
      onFontScaleChange={vi.fn()}
      onFontScaleModeChange={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole('tab', { name: 'Shortcuts' }));
  return { ...result, onClose };
}
function edit(label = 'Play/Pause') {
  fireEvent.click(screen.getByRole('option', { name: new RegExp(`^${label}`) }));
  fireEvent.click(screen.getByRole('button', { name: 'Modify shortcut' }));
  const dialog = screen.getByRole('dialog', { name: `Change shortcut: ${label}` });
  return {
    dialog,
    input: within(dialog).getByLabelText('New shortcut'),
    save: within(dialog).getByRole('button', { name: 'Save' }),
  };
}
function keyValue(label = 'Play/Pause') {
  return screen.getByRole('option', { name: new RegExp(`^${label}`) }).querySelector('kbd')
    ?.textContent;
}

it('searches names and pressed keys without changing bindings, and clears an empty result', () => {
  const { onClose } = openSettings();
  expect(screen.getAllByRole('option')).toHaveLength(10);
  const search = screen.getByLabelText('Search shortcuts');
  fireEvent.change(search, { target: { value: 'Play/Pause' } });
  expect(screen.getAllByRole('option')).toHaveLength(1);
  fireEvent.change(search, { target: { value: 'unmatched action' } });
  expect(screen.getByText('No matching actions')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  fireEvent.click(screen.getByRole('button', { name: 'Find by key' }));
  fireEvent.keyDown(search, { key: ' ' });
  expect(screen.getAllByRole('option')).toHaveLength(1);
  expect(keyValue()).toBeTruthy();
  expect(loadUserOverrides().size).toBe(0);
  fireEvent.keyDown(search, { key: 'Escape' });
  expect(screen.getAllByRole('option')).toHaveLength(10);
  expect(onClose).not.toHaveBeenCalled();
});

it('confirms a binding, reads it after remount, routes playback through it and restores the default', () => {
  const view = openSettings();
  const original = keyValue();
  const editor = edit();
  fireEvent.keyDown(editor.input, { key: 'p' });
  expect(loadUserOverrides().has('playPause')).toBe(false);
  fireEvent.click(editor.save);
  expect(keyValue()).toBe('P');
  expect(playbackKeyAction(new KeyboardEvent('keydown', { key: 'p' }))).toBe('playPause');
  expect(playbackKeyAction(new KeyboardEvent('keydown', { key: ' ' }))).toBeNull();
  view.unmount();
  openSettings();
  expect(keyValue()).toBe('P');
  fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
  expect(keyValue()).toBe(original);
  expect(loadUserOverrides().has('playPause')).toBe(false);
  expect(playbackKeyAction(new KeyboardEvent('keydown', { key: ' ' }))).toBe('playPause');
});

it.each(['+', '|'])(
  'round-trips the literal %s key through recording, persistence and playback',
  (key) => {
    const view = openSettings();
    const editor = edit();
    fireEvent.keyDown(editor.input, { key, shiftKey: true });
    expect(editor.save).not.toBeDisabled();
    fireEvent.click(editor.save);
    const displayedKey = keyValue();
    expect(displayedKey).toContain(key);
    view.unmount();
    openSettings();
    expect(keyValue()).toBe(displayedKey);
    expect(playbackKeyAction(new KeyboardEvent('keydown', { key, shiftKey: true }))).toBe(
      'playPause',
    );
  },
);

it('preserves a recorded Control shortcut on macOS without treating it as Command', () => {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
  const view = openSettings();
  const editor = edit();
  fireEvent.keyDown(editor.input, { key: 'p', ctrlKey: true });
  fireEvent.click(editor.save);
  expect(keyValue()).toMatch(/Ctrl|Control|⌃/);
  expect(keyValue()).not.toContain('⌘');
  view.unmount();
  openSettings();
  expect(keyValue()).toMatch(/Ctrl|Control|⌃/);
  expect(playbackKeyAction(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true }))).toBe(
    'playPause',
  );
  expect(playbackKeyAction(new KeyboardEvent('keydown', { key: 'p', metaKey: true }))).toBeNull();
});

it('cancels pending input and blocks an overlapping binding without dismissing settings', () => {
  saveUserOverride('playPause', 'p');
  const { onClose } = openSettings();
  let editor = edit();
  fireEvent.keyDown(editor.input, { key: 'x' });
  fireEvent.click(within(editor.dialog).getByRole('button', { name: 'Cancel' }));
  expect(keyValue()).toBe('P');
  editor = edit('Play this segment');
  fireEvent.keyDown(editor.input, { key: 'p' });
  expect(within(editor.dialog).getByText(/Already used by/)).toBeTruthy();
  expect(editor.save).toBeDisabled();
  fireEvent.keyDown(editor.input, { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: 'Change shortcut: Play this segment' })).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
  expect(loadUserOverrides().has('playSegment')).toBe(false);
});

it.each([
  ['j', 'replayBack'],
  ['k', 'pausePlayback'],
  ['l', 'seekForward'],
] as const)(
  'rejects saving %s over replay and preserves dispatch after reopening settings',
  (key, action) => {
    const view = openSettings();
    const original = keyValue('Delete segment');
    const editor = edit('Delete segment');
    fireEvent.keyDown(editor.input, { key });
    expect(within(editor.dialog).getByText(/Already used by/)).toBeVisible();
    expect(editor.save).toBeDisabled();
    fireEvent.click(editor.save);
    expect(loadUserOverrides().has('deleteSegment')).toBe(false);
    view.unmount();
    const reopened = openSettings();
    expect(keyValue('Delete segment')).toBe(original);
    reopened.unmount();
    expect(playbackKeyAction(new KeyboardEvent('keydown', { key }), true)).toBe(action);
    expect(edgeKeyAction(new KeyboardEvent('keydown', { key }))).toBeNull();
  },
);

it('keeps failed input and previous binding so saving can be retried', () => {
  saveUserOverride('playPause', 'p');
  openSettings();
  const editor = edit();
  fireEvent.keyDown(editor.input, { key: 'x' });
  // jsdom Storage methods live on its prototype; the Node fallback owns its methods.
  const storage = localStorage instanceof Storage ? Storage.prototype : localStorage;
  const fail = vi.spyOn(storage, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });
  fireEvent.click(editor.save);
  expect(within(editor.dialog).getByText(/Could not save the shortcut/)).toBeTruthy();
  expect(editor.input).toHaveValue('X');
  expect(loadUserOverrides().get('playPause')).toBe('p');
  expect(playbackKeyAction(new KeyboardEvent('keydown', { key: 'p' }))).toBe('playPause');
  fail.mockRestore();
  fireEvent.click(editor.save);
  expect(keyValue()).toBe('X');
  expect(loadUserOverrides().get('playPause')).toBe('x');
  expect(playbackKeyAction(new KeyboardEvent('keydown', { key: 'x' }))).toBe('playPause');
});

it('keeps Tab for focus, rejects modifier-only and IME input, and explicitly records special keys', () => {
  openSettings();
  const editor = edit('Play this segment');
  fireEvent.keyDown(editor.input, { key: 'Control', ctrlKey: true });
  expect(editor.save).toBeDisabled();
  expect(within(editor.dialog).getByText(/Add a regular key/)).toBeTruthy();
  fireEvent.keyDown(editor.input, { key: 'p', isComposing: true });
  fireEvent.keyDown(editor.input, { key: 'Tab' });
  expect(editor.input).toHaveValue('');
  expect(editor.save).toBeDisabled();
  fireEvent.change(within(editor.dialog).getByLabelText('Special keys'), {
    target: { value: 'escape' },
  });
  expect(editor.save).not.toBeDisabled();
  fireEvent.click(editor.save);
  expect(playbackKeyAction(new KeyboardEvent('keydown', { key: 'Escape' }))).toBe('playSegment');
});

it('does not overwrite another action while restoring, and ignores malformed stored overrides', () => {
  localStorage.setItem(
    'jieyu-keybindings',
    JSON.stringify({ playPause: 42, playSegment: null, undo: {} }),
  );
  expect(loadUserOverrides().size).toBe(0);
  saveUserOverride('playPause', 'p');
  saveUserOverride('playSegment', 'space');
  openSettings();
  fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
  expect(screen.getByRole('alert').textContent).toContain('Already used by');
  expect(keyValue()).toBe('P');
  expect(loadUserOverrides().get('playSegment')).toBe('space');
});

it('keeps background playback and edge commands inactive for settings targets and composition', () => {
  saveUserOverride('undo', 'u');
  openSettings();
  const option = screen.getByRole('option', { name: /^Undo/ });
  let edge: ReturnType<typeof edgeKeyAction> = 'undo';
  let playback: ReturnType<typeof playbackKeyAction> = 'playPause';
  const listener = (event: KeyboardEvent) => {
    edge = edgeKeyAction(event);
    playback = playbackKeyAction(event);
  };
  window.addEventListener('keydown', listener);
  try {
    fireEvent.keyDown(option, { key: 'u' });
    expect(edge).toBeNull();
    fireEvent.keyDown(option, { key: ' ' });
    expect(playback).toBeNull();
    expect(edgeKeyAction(new KeyboardEvent('keydown', { key: 'u' }))).toBe('undo');
    expect(edgeKeyAction(new KeyboardEvent('keydown', { key: 'u', isComposing: true }))).toBeNull();
    expect(
      playbackKeyAction(new KeyboardEvent('keydown', { key: ' ', isComposing: true })),
    ).toBeNull();
  } finally {
    window.removeEventListener('keydown', listener);
    removeUserOverride('undo');
  }
});
