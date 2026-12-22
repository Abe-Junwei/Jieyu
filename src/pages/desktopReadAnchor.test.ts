// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { desktopReadAnchor } from './desktopReadAnchor';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it('keeps the first visible control behind Settings anchored and skips a detached page', () => {
  const main = document.createElement('main');
  main.className = 'app-main';
  const panel = document.createElement('section');
  panel.className = 'desktop-project-read';
  const controls = [document.createElement('button'), document.createElement('input')];
  panel.append(...controls);
  main.append(panel);
  const settings = document.createElement('button');
  document.body.append(main, settings);
  settings.focus();
  vi.spyOn(main, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 600));
  vi.spyOn(controls[0]!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -45, 80, 30));
  const position = vi
    .spyOn(controls[1]!, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(0, 30, 80, 30));
  const restore = desktopReadAnchor();
  position.mockReturnValue(new DOMRect(0, 430, 80, 42));
  restore?.();
  expect(main.scrollTop).toBe(400);
  expect(settings).toHaveFocus();
  panel.remove();
  restore?.();
  expect(main.scrollTop).toBe(400);
});
