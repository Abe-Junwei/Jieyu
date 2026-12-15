import { describe, expect, it } from 'vitest';
import { resolveJieyuIcon } from './jieyuIcon';

describe('resolveJieyuIcon', () => {
  it.each([
    ['Link2Off', 'LinkHorizontalOff'],
    ['Unlink', 'LinkBroken'],
    ['SquareSplitVertical', 'SquareAxisHorizontal'],
  ])('keeps the transcription icon %s after the Lucide rename', (name, canonical) => {
    const icon = resolveJieyuIcon(name);
    expect(icon).not.toBe(resolveJieyuIcon('CircleQuestionMark'));
    expect(icon).toBe(resolveJieyuIcon(canonical));
  });
});
