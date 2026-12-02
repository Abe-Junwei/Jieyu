// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { playbackKeyAction, playbackKeyLabel } from './playbackKeys';

it('leaves Space on native buttons to their action while keeping background playback', () => {
  const button = document.createElement('button');
  const icon = document.createElement('span');
  button.appendChild(icon);
  let action: ReturnType<typeof playbackKeyAction> | undefined;
  button.addEventListener('keydown', (event) => {
    action = playbackKeyAction(event);
  });
  icon.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
  expect(action).toBeNull();
  expect(playbackKeyAction(new KeyboardEvent('keydown', { key: ' ', code: 'Space' }))).toBe(
    'playPause',
  );
});

it('shows the effective user shortcut rather than a hardcoded Space hint', () => {
  localStorage.setItem('jieyu-keybindings', JSON.stringify({ playPause: 'p' }));
  try {
    expect(playbackKeyLabel('en-US')).toBe('P');
    expect(playbackKeyAction(new KeyboardEvent('keydown', { key: 'p' }))).toBe('playPause');
    expect(playbackKeyAction(new KeyboardEvent('keydown', { key: ' ', code: 'Space' }))).toBeNull();
  } finally {
    localStorage.removeItem('jieyu-keybindings');
  }
});
