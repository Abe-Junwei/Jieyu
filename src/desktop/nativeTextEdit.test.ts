import { expect, it } from 'vitest';
import { nativeTextReplacement } from './nativeTextEdit';
it('uses native caret positions to disambiguate repeated input and leaves IME to its guarded composition path', () => {
  expect(
    nativeTextReplacement('aaaa', 'aaaaa', { inputType: 'insertText', data: 'a', caret: 2 }),
  ).toEqual({ start: 1, end: 1, text: 'a' });
  expect(
    nativeTextReplacement('aaaa', 'aaa', {
      inputType: 'deleteContentBackward',
      data: null,
      caret: 1,
    }),
  ).toEqual({ start: 1, end: 2, text: '' });
  expect(
    nativeTextReplacement('a', 'ā', { inputType: 'insertCompositionText', data: 'ā', caret: 1 }),
  ).toBeUndefined();
  expect(
    nativeTextReplacement('ab', 'ax', { inputType: 'insertText', data: 'q', caret: 2 }),
  ).toBeUndefined();
});
