// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { playbackKeyAction, replayKeyHint } from './playbackKeys';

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

afterEach(() => localStorage.removeItem('jieyu-keybindings'));

it('dispatches JKL only when enabled and yields to existing overrides', () => {
  const key = (key: string, other: KeyboardEventInit = {}) =>
    new KeyboardEvent('keydown', { key, ...other });
  expect(playbackKeyAction(key('j'))).toBeNull();
  expect(['J', 'k', 'l'].map((value) => playbackKeyAction(key(value), true))).toEqual([
    'replayBack',
    'pausePlayback',
    'seekForward',
  ]);
  expect(playbackKeyAction(key('j', { ctrlKey: true }), true)).toBeNull();
  expect(playbackKeyAction(key('j', { isComposing: true }), true)).toBeNull();
  localStorage.setItem('jieyu-keybindings', JSON.stringify({ playSegment: 'j', markSegment: 'l' }));
  expect(playbackKeyAction(key('j'), true)).toBe('playSegment');
  expect(playbackKeyAction(key('l'), true)).toBeNull();
  expect(replayKeyHint('seekForward')).toBeNull();
});

it('lets JKL through focused transport buttons while Space activates the button', () => {
  const dock = document.createElement('div');
  dock.className = 'desktop-tx-range-controls';
  const button = document.createElement('button');
  dock.appendChild(button);
  const handled: ReturnType<typeof playbackKeyAction>[] = [];
  button.addEventListener('keydown', (event) => handled.push(playbackKeyAction(event, true)));
  for (const key of ['j', ' ', 'k', 'l'])
    button.dispatchEvent(new KeyboardEvent('keydown', { key }));
  expect(handled).toEqual(['replayBack', null, 'pausePlayback', 'seekForward']);
});

it('routes Space and Shift+Space only on the timeline target itself', () => {
  const card = document.createElement('button');
  card.dataset.timelineTarget = '';
  const actions: ReturnType<typeof playbackKeyAction>[] = [];
  card.addEventListener('keydown', (event) => actions.push(playbackKeyAction(event)));
  for (const shiftKey of [false, true])
    card.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', shiftKey }));
  const segment = document.createElement('div');
  segment.dataset.timelineTarget = '';
  const tool = document.createElement('button');
  segment.appendChild(tool);
  segment.addEventListener('keydown', (event) => actions.push(playbackKeyAction(event)));
  tool.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
  expect(actions).toEqual(['playPause', 'playSegment', null]);
});
