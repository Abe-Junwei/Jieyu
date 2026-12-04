import { expect, it } from 'vitest';
import { TextInputGroups } from './useDesktopTextInputGroups';
it('groups input events, cutting on pause, caret move, paste, blur and IME boundaries', () => {
  const groups = new TextInputGroups();
  const field = {};
  const next = (at: number, start: number, end: number, inputType = 'insertText') =>
    groups.next({
      key: 'unit/layer',
      field,
      at,
      before: { start, end: start },
      after: { start: end, end },
      inputType,
    });
  const first = next(0, 0, 1);
  expect(next(700, 1, 2)).toBe(first);
  const paused = next(1701, 2, 3);
  expect(paused).not.toBe(first);
  const moved = next(1800, 0, 1);
  expect(moved).not.toBe(paused);
  const paste = next(1850, 1, 5, 'insertFromPaste');
  expect(paste).not.toBe(moved);
  expect(next(1900, 5, 6)).not.toBe(paste);
  groups.composition(true);
  const ime = next(2000, 6, 7, 'insertCompositionText');
  expect(next(8000, 6, 8, 'insertCompositionText')).toBe(ime);
  groups.composition(false);
  expect(next(8001, 6, 8, 'insertCompositionText')).toBe(ime);
  const afterIme = next(8100, 8, 9);
  expect(afterIme).not.toBe(ime);
  groups.break();
  expect(next(8150, 9, 10)).not.toBe(afterIme);
});
