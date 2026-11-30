import { expect, it } from 'vitest';
import { splitUntimedParagraphs } from './desktopUntimedParagraphs';
it('1b7 explicit paste splits only blank lines and preserves intraparagraph newlines and punctuation', () => {
  expect(splitUntimedParagraphs('one. Two!\r\nline\r\n \r\n\r\nthree, four?\nlast')).toEqual([
    'one. Two!\nline',
    'three, four?\nlast',
  ]);
  expect(splitUntimedParagraphs('\n\n  \n\n')).toEqual([]);
  expect(splitUntimedParagraphs('𠀀甲\n乙')).toEqual(['𠀀甲\n乙']);
});
